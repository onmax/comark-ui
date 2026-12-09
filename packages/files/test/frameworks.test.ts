import { renderHtmlFromDocument } from "@comark/html";
import { MarkdownDocument as ReactDocument } from "@comark/react";
import { MarkdownDocument as VueDocument } from "@comark/vue";
import { type MarkdownDocument, parseMarkdown } from "comark";
import { createElement } from "react";
import { renderToString as renderReact } from "react-dom/server";
import { compile } from "svelte/compiler";
import { describe, expect, it } from "vite-plus/test";
import { createSSRApp, h } from "vue";
import { renderToString as renderVue } from "vue/server-renderer";
import { readFile } from "node:fs/promises";
import files from "../src/index.ts";
import { components as htmlComponents } from "../src/html.ts";
import { components as reactComponents } from "../src/react.ts";
import { components as vueComponents } from "../src/vue.ts";

const renderers = {
  html: (value: MarkdownDocument) => renderHtmlFromDocument(value, { components: htmlComponents }),
  vue: (value: MarkdownDocument) =>
    renderVue(createSSRApp({ render: () => h(VueDocument, { value, components: vueComponents }) })),
  react: (value: MarkdownDocument) =>
    renderReact(createElement(ReactDocument, { value, components: reactComponents })),
};
// Drops what differs only in serialization: comments, whitespace, empty attribute values, and the HTML renderer's inline
// styles and script. It drops the mark a component's root carries too, which lets its styles lay out the server render.
const normalize = (html: string) =>
  html
    .replace(/^<div class="comark-content ?">(.*)<\/div>$/s, "$1")
    .replace(/ data-comark-mounts(="")?/g, "")
    .replace(/<style[^>]*>.*?<\/style>|<script>.*?<\/script>/gs, "")
    .replace(/<!--.*?-->/g, "")
    .replace(/=""/g, "")
    .replace(/>\s+</g, "><")
    .replace(/\s+/g, " ")
    .trim();

const source = [
  '::files{title="Skill" selected="b.ts"}',
  "```md [skills/a/SKILL.md] # entry",
  "---",
  "name: a",
  "---",
  "",
  "# A",
  "",
  "Hello {name}.",
  "```",
  "",
  "```ts [b.ts]",
  "export const b = 1;",
  "```",
  "::",
].join("\n");

describe("comark-files renderers", () => {
  it("draws the same browser in HTML, Vue, and React", async () => {
    const document = await parseMarkdown(source, { plugins: [files()] });
    const html = await renderers.html(document);
    const vue = await renderers.vue(document);
    const react = renderers.react(document);
    for (const out of [html, vue, react]) {
      expect(normalize(out)).toContain('class="cfs-tree"');
      expect(normalize(out)).toContain("Hello {name}.");
    }
    expect(normalize(vue)).toBe(normalize(html));
    expect(normalize(react)).toBe(normalize(html));
  });

  it("compiles the Svelte components", async () => {
    for (const name of ["Files", "FilesIcon"]) {
      const code = await readFile(new URL(`../src/svelte/${name}.svelte`, import.meta.url), "utf8");
      expect(() => compile(code, { filename: `${name}.svelte` })).not.toThrow();
    }
  });
});
