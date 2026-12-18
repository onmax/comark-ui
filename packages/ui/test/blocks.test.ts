import { parseMarkdown } from "comark";
import * as m from "markshape";
import { expect, it } from "vite-plus/test";
import { defineComponent, h } from "vue";
import { svelteBundle } from "../../math/test/svelte-bundle.ts";
import { blocks, defineBlocks, readBlock } from "../src/blocks.ts";
import { createEditorCodec } from "../src/editor.ts";
import { vueServerRender } from "./vue-server-render.ts";

const body = `## **New** routes

Read [the map](/map).

- [Walk](/walk)
- [Ride](/ride)

> [A note](/note) with *emphasis*.

:::more
### More routes
:::`;
const markdown = `::field-note{:speaker="authors.0"}
${body}
::
`;

const notes = blocks({
  "field-note"({ headings, props, hasSlot, slot, issue }) {
    if (headings[0]) {
      if (props.headline) issue("Remove the headline prop and keep the Markdown heading.");
      slot("headline", headings[0]);
    } else if (!props.headline && !hasSlot("headline")) issue("Add a Markdown heading.");
  },
});

it.each([true, false])("reads direct Markdown with autoUnwrap %s", async (autoUnwrap) => {
  const { nodes } = await parseMarkdown(markdown, { autoUnwrap });
  const node = nodes[0];
  if (!Array.isArray(node) || node[0] !== "field-note") throw new Error("Missing field note");
  const original = structuredClone(node);
  const block = readBlock(node);
  expect(block.headings.map((item) => item.text)).toEqual(["New routes"]);
  expect(block.links.map(({ href, text }) => [href, text])).toEqual([
    ["/walk", "Walk"],
    ["/ride", "Ride"],
  ]);
  expect(block.lists[0]?.items.map((item) => item.text)).toEqual(["Walk", "Ride"]);
  expect(block.quotes[0]?.text).toBe("A note with emphasis.");
  expect(block.paragraphs[0]?.text).toBe("Read the map.");
  expect(node).toEqual(original);
});

it.each([true, false])(
  "distinguishes a lone link from a sentence with autoUnwrap %s",
  async (autoUnwrap) => {
    const links: string[] = [];
    await parseMarkdown("::note\nRead [more](/more).\n::\n\n::note\n[Map](/map)\n::", {
      autoUnwrap,
      plugins: [
        blocks({
          note(block) {
            links.push(...block.links.map((link) => link.href));
          },
        }),
      ],
    });
    expect(links).toEqual(["/map"]);
  },
);

it("keeps an existing slot and the unclaimed heading", async () => {
  const doc = await parseMarkdown("::field-note\n## Title\n\n#headline\nExisting\n::", {
    plugins: [notes],
  });
  expect(doc.meta.issues).toEqual([
    "`::field-note` 1: Use one direct child for the `headline` slot.",
  ]);
  expect(doc.nodes[0]).toMatchObject({
    2: ["h2", expect.anything(), "Title"],
    3: ["template", { name: "headline" }, "Existing"],
  });
});

it("accepts a manual slot and flags two sources for the same title", async () => {
  const doc = await parseMarkdown(
    '::field-note\n#headline\nManual\n::\n\n::field-note{headline="Old"}\n## New\n::',
    { plugins: [notes] },
  );
  expect(doc.meta.issues).toEqual([
    "`::field-note` 2: Remove the headline prop and keep the Markdown heading.",
  ]);
});

it("keeps the original binding and reports only the block that needs a heading", async () => {
  const doc = await parseMarkdown(
    markdown + '\n::field-note{headline="Legacy"}\n::\n\n::field-note\nIntro.\n::\n',
    { plugins: [notes] },
  );
  expect(doc.nodes[0]).toMatchObject({ 1: { ":speaker": "authors.0" } });
  expect(doc.meta.issues).toEqual(["`::field-note` 3: Add a Markdown heading."]);
  expect(doc.meta.issueRules).toEqual({
    "`::field-note` 3: Add a Markdown heading.": "comark/plugin-issue",
  });
});

const guide = defineBlocks({
  "field-note": {
    label: "Field note",
    description: "Start with a heading.",
    props: { speaker: { default: "authors.0" } },
    schema: m.block("field-note", {
      props: { speaker: m.optional(m.bound()) },
      fragments: { headline: m.heading(), body: m.rest() },
    }),
    template: body,
  },
});

it("edits Markdown and derives the slots again after saving", async () => {
  const codec = createEditorCodec({ plugins: [guide.plugin] });
  const inserted = await guide.create("field-note");
  expect(inserted).toBe(markdown.trimEnd());
  const doc = await codec.fromMarkdown(inserted);
  const title = doc.content?.[0]?.content?.[0];
  expect(title?.type).toBe("heading");
  const word = title?.content?.[0];
  if (!word) throw new Error("Missing title");
  word.text = "Old";
  const saved = await codec.toMarkdown(doc);
  expect(saved).toBe(markdown.replace("New", "Old"));
  expect(await codec.verify(saved)).toMatchObject({ writable: true });
  const page = await parseMarkdown(saved, { plugins: [guide.plugin] });
  expect(page.nodes[0]).toMatchObject({
    2: ["template", { name: "headline" }, ["strong", {}, "Old"], " routes"],
  });
});

it("renders each rich part once in Vue and Svelte", async () => {
  const source =
    "---\nauthors:\n  - Ada\n---\n\n" + markdown.replace("authors.0", "frontmatter.authors.0");
  const doc = await parseMarkdown(source, { plugins: [guide.plugin] });
  const FieldNote = defineComponent({
    props: { speaker: String },
    setup:
      (props, { slots }) =>
      () =>
        h("section", [h("h2", slots.headline?.()), slots.default?.(), h("footer", props.speaker)]),
  });
  const code = await svelteBundle(
    new URL("./fixtures/block-server.ts", import.meta.url).href,
    "server",
  );
  const { render } = await import(
    /* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
  );
  for (const html of [await vueServerRender(doc, { "field-note": FieldNote }), render(doc)]) {
    const body = html.replace(/<!--.*?-->/g, "");
    expect(body).toContain("<h2><strong>New</strong> routes</h2>");
    expect(body.match(/New/g)).toHaveLength(1);
    expect(body).toContain('href="/walk"');
    expect(body).toContain("<em>emphasis</em>");
    expect(body).toContain("More routes");
    expect(body).toContain("<footer>Ada</footer>");
  }
});

it("renders the nested template with only the first answer open and the list intact", async () => {
  const FaqItem = m.block("faq-item", {
    fragments: { question: m.heading(), steps: m.optional(m.list()), body: m.rest() },
  });
  const help = defineBlocks({
    faq: {
      label: "FAQ",
      description: "Add one item per question.",
      schema: m.block("faq", {
        fragments: { items: m.pipe(m.children(FaqItem), m.minLength(1)) },
      }),
      template: `
        :::faq-item{:expanded="true"}
        ### Can I *cancel*?

        Open [Settings](/settings).

        You keep access until renewal.
        :::

        :::faq-item
        ### Where are invoices?

        3. Open Billing.
           - Choose Invoices.
        4. Download the PDF.
        :::
      `,
    },
    "faq-item": {
      label: "Question",
      description: "Start with the question.",
      props: { expanded: { type: "boolean", default: false } },
      schema: FaqItem,
    },
  });
  const doc = await parseMarkdown(await help.create("faq"), { plugins: [help.plugin] });
  expect(doc.meta.issues).toEqual([]);
  const html = await vueServerRender(doc, {
    faq: defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h("section", slots.default?.()),
    }),
    "faq-item": defineComponent({
      props: { expanded: Boolean },
      setup:
        (props, { slots }) =>
        () =>
          h("details", { open: props.expanded }, [
            h("summary", slots.question?.()),
            slots.default?.(),
            slots.steps?.(),
          ]),
    }),
  });
  const output = html.replace(/<!--.*?-->/g, "");
  expect(output.match(/<details[^>]*>/g)).toEqual(["<details open>", "<details>"]);
  expect(output).toContain("<summary>Can I <em>cancel</em>?</summary>");
  expect(output).toContain('href="/settings"');
  expect(output).toContain("<p>You keep access until renewal.</p>");
  expect(output).toContain('<ol start="3">');
  expect(output).toContain("<ul><li>Choose Invoices.</li></ul>");
});
