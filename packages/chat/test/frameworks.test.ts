import { Writable } from "node:stream";
import type { UIMessage } from "ai";
import { createElement } from "react";
import { prerenderToNodeStream } from "react-dom/static";
import { compile } from "svelte/compiler";
import { describe, expect, it } from "vite-plus/test";
import { Comment, createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { expectSvelteToCompile } from "../../../test/svelte.ts";
import { MessageParts as ReactParts } from "../src/react.ts";
import { MessageParts as VueParts } from "../src/vue.ts";
import { mixed } from "./fixtures/parts.ts";
import { svelte } from "./svelte-render.ts";

const parts: UIMessage["parts"] = [
  { type: "reasoning", text: "Check the *config*.", state: "done" },
  {
    type: "tool-read_file",
    toolCallId: "c1",
    state: "output-available",
    input: { path: "a.ts" },
    output: "ok",
  },
  { type: "tool-deploy", toolCallId: "c2", state: "input-streaming", input: undefined },
  { type: "text", text: "Done. See **a.ts**.", state: "done" },
  {
    type: "file",
    mediaType: "application/pdf",
    url: "https://example.com/r.pdf",
    filename: "r.pdf",
  },
];

async function react(element: ReturnType<typeof createElement>) {
  const { prelude } = await prerenderToNodeStream(element);
  let html = "";
  await new Promise<void>((resolve, reject) =>
    prelude
      .pipe(
        new Writable({
          write(chunk, _encoding, next) {
            html += String(chunk);
            next();
          },
        }),
      )
      .on("finish", resolve)
      .on("error", reject),
  );
  return html;
}

// Drops what differs only in serialization: comments, whitespace, React's Suspense markers, and empty attributes.
const normalize = (html: string) =>
  html
    .replace(/<!--.*?-->/g, "")
    .replace(/<template[^>]*><\/template>/g, "")
    .replace(/ (rel|target|download)="[^"]*"/g, "")
    .replace(/>\s+/g, ">")
    .replace(/\s+</g, "<")
    .trim();

describe("comark-chat renderers", () => {
  it("renders the same message in Vue and React", async () => {
    const vue = normalize(
      await renderToString(createSSRApp({ render: () => h(VueParts, { parts }) })),
    );
    const html = normalize(await react(createElement(ReactParts, { parts })));
    expect(vue).toContain('<ul class="cht-trace">');
    expect(vue).toContain(
      '<li class="cht-step" data-kind="tool" data-status="running"><div class="cht-line">',
    );
    expect(vue).toContain("<strong>a.ts</strong>");
    expect(vue).toContain('<a class="cht-file" href="https://example.com/r.pdf">');
    for (const [name, markup] of [
      ["vue", vue],
      ["react", html],
    ])
      for (const piece of [
        "cht-trace",
        '<summary class="cht-line">',
        "deploy",
        "Running",
        "<strong>a.ts</strong>",
        "r.pdf",
      ])
        expect(markup, `${name}: ${piece}`).toContain(piece);
  });

  it("draws the body of a closed fold on the server", async () => {
    const vue = await renderToString(createSSRApp({ render: () => h(VueParts, { parts: mixed }) }));
    for (const markup of [
      vue,
      await react(createElement(ReactParts, { parts: mixed })),
      await svelte(mixed),
    ])
      expect(normalize(markup)).toContain("<pre><code>ok</code></pre>");
  });

  it("shows an image by a relative URL", async () => {
    const image: UIMessage["parts"] = [
      { type: "file", mediaType: "image/png", url: "/uploads/a.png" },
    ];
    const img = '<img class="cht-image" alt="image/png" src="/uploads/a.png" loading="lazy"';
    expect(
      await renderToString(createSSRApp({ render: () => h(VueParts, { parts: image }) })),
    ).toContain(img);
    expect(await react(createElement(ReactParts, { parts: image }))).toContain(img);
    expect(await svelte(image)).toContain(img);
  });

  it("lets a slot or a render function replace a kind of part", async () => {
    const vue = await renderToString(
      createSSRApp({
        render: () =>
          h(VueParts, { parts }, { tool: ({ title }: { title: string }) => h("b", title) }),
      }),
    );
    expect(vue).toContain("<b>read file</b>");
    const html = await react(
      createElement(ReactParts, {
        parts,
        render: { tool: ({ title }) => createElement("b", null, title), file: () => null },
      }),
    );
    expect(html).toContain("<b>read file</b>");
    expect(html).not.toContain("r.pdf");
  });

  it("keeps the default for a part that a Vue slot renders nothing for", async () => {
    const vue = await renderToString(
      createSSRApp({
        render: () =>
          h(
            VueParts,
            { parts },
            {
              tool: ({ title }: { title: string }) =>
                title === "deploy" ? [h("b", title)] : [h(Comment)],
            },
          ),
      }),
    );
    expect(vue).toContain("<b>deploy</b>");
    expect(vue).toContain('<summary class="cht-line">');
  });

  it("renders text and reasoning with the app's own Markdown when it brings one", async () => {
    const vue = await renderToString(
      createSSRApp({
        render: () =>
          h(VueParts, { parts }, { markdown: ({ value }: { value: string }) => h("q", value) }),
      }),
    );
    expect(vue).toContain("<q>Check the *config*.</q>");
    expect(vue).toContain("<q>Done. See **a.ts**.</q>");
    const html = await react(
      createElement(ReactParts, {
        parts,
        render: { markdown: ({ value }) => createElement("q", null, value) },
      }),
    );
    expect(html).toContain("<q>Done. See **a.ts**.</q>");
  });

  it("keeps the default file for a file override that draws only images", async () => {
    const vue = await renderToString(
      createSSRApp({
        render: () =>
          h(
            VueParts,
            { parts: mixed },
            {
              file: ({ image, name }: { image?: string; name: string }) =>
                image ? [h("img", { class: "mine-image", alt: name, src: image })] : [h(Comment)],
            },
          ),
      }),
    );
    const html = await react(
      createElement(ReactParts, {
        parts: mixed,
        render: {
          file: ({ image, name }) =>
            image
              ? createElement("img", { className: "mine-image", alt: name, src: image })
              : undefined,
        },
      }),
    );
    const files = (markup: string) =>
      normalize(markup).match(/<img[^>]*>|<a class="cht-file".*?<\/a>|<ul[^]*?<\/ul>/g);
    const expected = [
      '<img class="mine-image" alt="a.png" src="/uploads/a.png"/>',
      '<a class="cht-file" href="https://example.com/r.pdf"><span class="cht-file-name">r.pdf</span><span class="cht-file-type">application/pdf</span></a>',
      expect.stringContaining('<li class="cht-step" data-kind="tool" data-status="done"><details>'),
    ];
    expect(files(vue.replace(/<img([^>]*)>/g, "<img$1/>"))).toEqual(expected);
    expect(files(html)).toEqual(expected);
    expect(files(await svelte(mixed, "Files"))).toEqual(expected);
  });

  it("lets `part` replace any part and leave the others to the default", async () => {
    const vue = normalize(
      await renderToString(
        createSSRApp({
          render: () =>
            h(
              VueParts,
              { parts: mixed },
              {
                part: ({ index, part }: { index: number; part: { type: string } }) =>
                  part.type === "text"
                    ? [h("i", { "data-index": index }, part.type)]
                    : part.type.startsWith("tool-")
                      ? [h("b", { "data-index": index }, part.type)]
                      : [h(Comment)],
              },
            ),
        }),
      ),
    );
    const html = normalize(
      await react(
        createElement(ReactParts, {
          parts: mixed,
          render: {
            part: ({ index, part }) =>
              part.type === "text"
                ? createElement("i", { "data-index": index }, part.type)
                : part.type.startsWith("tool-")
                  ? createElement("b", { "data-index": index }, part.type)
                  : undefined,
          },
        }),
      ),
    );
    const out = normalize(await svelte(mixed, "Part"));
    for (const [name, markup] of [
      ["vue", vue],
      ["react", html],
      ["svelte", out],
    ] as const) {
      expect(markup, name).toContain('<div class="cht"><i data-index="0">text</i><img');
      expect(markup, name).toContain('<a class="cht-file" href="https://example.com/r.pdf">');
      expect(markup, name).toContain('<b data-index="3">tool-read_file</b>');
      expect(markup, name).not.toContain("<details>");
    }
    // Vue and React take a replaced step out of the trace. A Svelte snippet can't say beforehand that it replaces one.
    expect(out).toContain(
      '<ul class="cht-trace"><li class="cht-step" data-kind="tool" data-status="done"><b data-index="3">',
    );
    expect(vue).not.toContain("cht-trace");
    expect(html).not.toContain("cht-trace");
  });

  it("puts other attributes on the root element", async () => {
    const root = '<div data-slot="message-parts" class="cht mine">';
    const sorted = (markup: string) =>
      normalize(markup).replace(/^<div class="cht mine" data-slot="message-parts">/, root);
    const vue = await renderToString(
      createSSRApp({
        render: () => h(VueParts, { parts: mixed, class: "mine", "data-slot": "message-parts" }),
      }),
    );
    const html = await react(
      createElement(ReactParts, {
        parts: mixed,
        className: "mine",
        // @ts-expect-error React's types take `data-*` only in JSX.
        "data-slot": "message-parts",
      }),
    );
    expect(sorted(vue).startsWith(root), vue).toBe(true);
    expect(sorted(html).startsWith(root), html).toBe(true);
    expect(sorted(await svelte(mixed, "Files")).startsWith(root)).toBe(true);
  });

  it("joins the root's own class with a Svelte class given as text, a list, or a map", async () => {
    const html = await svelte(mixed, "Class");
    expect(html.match(/<div class="cht(?: [^"]*)?"/g)).toEqual([
      '<div class="cht text"',
      '<div class="cht list on"',
      '<div class="cht map"',
    ]);
  });

  it("ships Svelte components that compile", async () => {
    for (const file of ["MessageParts", "MessageMarkdown", "Fold", "Line"])
      await expectSvelteToCompile(import.meta.url, compile, `${file}.svelte`, file);
  });
});
