import { parseMarkdown } from "comark";
import * as m from "markshape";
import { expect, expectTypeOf, it } from "vite-plus/test";
import { defineBlocks, readBlock, readComponentProp, writeComponentProp } from "../src/index.ts";

const hasLink = (nodes: m.Nodes): boolean =>
  nodes.some(
    (node) => typeof node !== "string" && (node[0] === "a" || hasLink(node.slice(2) as m.Node[])),
  );

const page = defineBlocks({
  "trail-guide": {
    label: "Trail guide",
    description: "Start with a heading and list the routes.",
    props: { guide: { default: "frontmatter.guides.0" } },
    template: "## **New** routes\n\n- [Walk](/walk)\n- [Ride](/ride)",
    schema: m.pipe(
      m.block("trail-guide", {
        props: {
          tone: m.optional(m.picklist(["quiet", "bright"]), "quiet"),
          guide: m.optional(m.bound()),
          distance: m.optional(m.number(), 0),
          featured: m.optional(m.boolean(), false),
        },
        fragments: { headline: m.heading(), routes: m.optional(m.list()), body: m.richText() },
      }),
      m.check<{ routes?: m.Nodes[]; body: m.Nodes }>(
        ({ routes = [], body }) => hasLink([...routes.flat(), ...body]),
        "Add a link to a route.",
      ),
    ),
  },
  span: { label: "Span", description: "A bridge." },
});
const plugins = [page.plugin];

it("gives an agent the same pattern and settings as the insert menu without sending code", async () => {
  const info = structuredClone(page.componentInfo);
  expect(info["trail-guide"]).toMatchObject({
    kind: "block",
    content: { headline: { from: "heading", required: true } },
    props: { tone: { options: ["quiet", "bright"] } },
  });
  // A Content store checks `from` against these four, so the catalog must say so.
  expectTypeOf(info["trail-guide"]!.content!.headline!.from).toEqualTypeOf<
    "heading" | "paragraph" | "list" | "quote"
  >();
  const md = await page.create("trail-guide");
  expect(md)
    .toBe(`::trail-guide{tone="quiet" :guide="frontmatter.guides.0" :distance="0" :featured="false"}
${info["trail-guide"]?.template}
::`);
  const doc = await parseMarkdown(md, { plugins });
  expect(doc.meta.issues).toEqual([]);
  expect(doc.nodes[0]).toMatchObject({
    1: { ":guide": "frontmatter.guides.0" },
    2: ["template", { name: "headline" }, ["strong", {}, "New"], " routes"],
    3: [
      "template",
      { name: "routes" },
      [
        "ul",
        {},
        ["li", {}, ["a", { href: "/walk" }, "Walk"]],
        ["li", {}, ["a", { href: "/ride" }, "Ride"]],
      ],
    ],
  });
});

it("keeps a block fence for a name that also has an inline writer", async () => {
  expect(await page.create("span")).toBe("::span\n::");
  expect(await page.create("span", "## Hello $&")).toBe("::span\n## Hello $&\n::");
});

it("checks each occurrence, accepts a manual slot and leaves unknown children alone", async () => {
  const manual = await page.create("trail-guide", "[Map](/map)\n\n#headline\nCustom");
  const missing = await page.create("trail-guide", ":::other\n## Inner\n:::");
  const doc = await parseMarkdown(manual + "\n\n" + missing, { plugins });
  expect(doc.meta.issues).toEqual([
    "`::trail-guide` 2: Add a heading for the `headline` slot.",
    "`::trail-guide` 2: Add a link to a route.",
  ]);
  expect(doc.meta.issueRules).toEqual({
    "`::trail-guide` 2: Add a heading for the `headline` slot.": "comark/blocks/missing-slot",
    "`::trail-guide` 2: Add a link to a route.": "comark/plugin-issue",
  });
  expect(doc.nodes[1]).toMatchObject({ 2: ["other", {}, ["h2", expect.anything(), "Inner"]] });
});

it.each([true, false])(
  "reads standalone logos and repeated cards with autoUnwrap %s",
  async (autoUnwrap) => {
    const { nodes } = await parseMarkdown(
      `::partners
- ![One](/one.png)
- [![Two](/two.png)](/two)

Read ![inline](/inline.png) here.

:::profile
![Three](/three.png)
:::

:::profile
![Four](/four.png)
:::
::`,
      { autoUnwrap },
    );
    const node = nodes[0];
    if (!Array.isArray(node) || node[0] !== "partners") throw new Error("Missing partners");
    const original = structuredClone(node);
    const { images, components } = readBlock(node);
    expect(images.map(({ src, alt, href }) => [src, alt, href])).toEqual([
      ["/one.png", "One", undefined],
      ["/two.png", "Two", "/two"],
    ]);
    expect(components("profile").map(({ node }) => readBlock(node).images[0]?.alt)).toEqual([
      "Three",
      "Four",
    ]);
    expect(node).toEqual(original);
  },
);

it("edits a setting without resolving a reference or dropping unknown props", () => {
  const props = { ":guide": "frontmatter.guides.0", custom: "ok" };
  const changed = writeComponentProp(props, "distance", 0);
  expect(changed).toEqual({ ...props, ":distance": "0" });
  expect(readComponentProp(changed!, "distance", "number")).toBe(0);
});

it("reads a setting as the type it was asked for", () => {
  const props = { open: true, size: "3", label: true, ":count": "2" };
  const open: boolean | undefined = readComponentProp(props, "open", "boolean");
  const size: number | undefined = readComponentProp(props, "size", "number");
  const label: string | undefined = readComponentProp(props, "label", "string");
  const missing: string | undefined = readComponentProp(props, "title", "string");
  expect([open, size, label, missing]).toEqual([true, 3, "true", undefined]);
  expect(readComponentProp(props, "count", "number")).toBe(2);
  expect(readComponentProp(props, ":count", "number")).toBe("2");
});

it("gives the second heading its own slot and keeps the first as a heading", async () => {
  const section = defineBlocks({
    guide: {
      label: "Guide",
      description: "Use the second heading as the subtitle.",
      schema: m.block("guide", {
        fragments: { title: m.heading(), subtitle: m.heading(m.richText()), body: m.richText() },
      }),
      unwrap: { title: false },
    },
  });
  const plugins = [section.plugin];
  const doc = await parseMarkdown("::guide\n## Map\n\n## *North*\n::", { plugins });
  expect(doc.nodes[0]).toMatchObject({
    2: ["template", { name: "title" }, ["h2", expect.anything(), "Map"]],
    3: ["template", { name: "subtitle" }, ["em", {}, "North"]],
  });
  expect(doc.meta.issues).toEqual([]);
  const short = await parseMarkdown("::guide\n## Map\n::", { plugins });
  expect(short.meta.issues).toEqual(["`::guide` 1: Add a heading for the `subtitle` slot."]);
});

it("uses the sentence a fragment gives for its own absence", async () => {
  const section = defineBlocks({
    guide: {
      label: "Guide",
      description: "Start with a heading.",
      schema: m.block("guide", {
        fragments: { title: m.pipe(m.heading(), m.missing("Name the route in a heading.")) },
      }),
    },
  });
  const doc = await parseMarkdown("::guide\n::", { plugins: [section.plugin] });
  expect(doc.meta.issues).toEqual(["`::guide` 1: Name the route in a heading."]);
  expect(Object.values(doc.meta.issueRules)).toEqual(["comark/blocks/missing-slot"]);
});

it("rejects a name that Comark would rewrite before matching the plugin", () => {
  expect(() => defineBlocks({ FieldNote: { label: "Note", description: "A note." } })).toThrow(
    'Use a lowercase Comark tag such as "field-note" instead of "FieldNote".',
  );
});

it("preserves both kinds of quotes in a choice", async () => {
  const size = `5' 6"`;
  const notes = defineBlocks({
    "field-note": {
      label: "Note",
      description: "A note.",
      schema: m.block("field-note", {
        props: { size: m.optional(m.picklist([size]), size) },
        fragments: { body: m.richText() },
      }),
    },
  });
  const doc = await parseMarkdown(await notes.create("field-note", "## Routes"), {
    plugins: [notes.plugin],
  });
  expect(doc.nodes[0]).toMatchObject({ 1: { size }, 2: ["h2", expect.anything(), "Routes"] });
  expect(doc.meta.issues).toEqual([]);
});

it("reports repeated manual slots without dropping either section", async () => {
  const md = await page.create("trail-guide", "[Map](/map)\n\n#headline\nOne\n\n#headline\nTwo");
  const doc = await parseMarkdown(md, { plugins });
  expect(doc.meta.issues).toEqual([
    "`::trail-guide` 1: Use one direct child for the `headline` slot.",
  ]);
  expect(doc.nodes[0]).toMatchObject({
    3: ["template", { name: "headline" }, "One"],
    4: ["template", { name: "headline" }, "Two"],
  });
});

it("shows nesting and wrapping in JSON and reports missing or unknown children", async () => {
  const group = defineBlocks({
    group: {
      label: "Group",
      description: "Add cards.",
      schema: m.block("group", {
        fragments: {
          intro: m.optional(m.paragraph()),
          quote: m.optional(m.quote()),
          cards: m.pipe(
            m.array(m.block("card", { fragments: { body: m.richText() } })),
            m.minLength(1),
          ),
          body: m.richText({ blocks: ["aside"] }),
        },
      }),
      unwrap: { intro: true },
      template: ":::card\n## Walk\n:::",
    },
    card: { label: "Card", description: "One card." },
  });
  expect(JSON.parse(JSON.stringify(group.componentInfo)).group).toMatchObject({
    children: { card: { required: true } },
    content: { intro: { unwrap: true }, quote: { unwrap: false } },
  });
  const doc = await parseMarkdown(
    "::group\n**Intro**\n\n> Quote\n\n:::other\nHi\n:::\n\n:::aside\nBy the way\n:::\n::",
    { plugins: [group.plugin] },
  );
  expect(doc.meta.issues).toEqual([
    expect.stringContaining(":::other"),
    expect.stringContaining(":::card"),
  ]);
  expect(doc.nodes[0]).toMatchObject({
    2: ["template", { name: "intro" }, ["strong", {}, "Intro"]],
    3: ["template", { name: "quote" }, ["blockquote", {}, "Quote"]],
    4: ["other", {}, "Hi"],
  });
});

it("reads the rich values of a route card from nested list items", async () => {
  const doc = await parseMarkdown(`::trail-card{href="/routes/marmot-ridge"}
## Marmot Ridge

- Distance
  - **8** km
- Climb
  - 320 m

> Look for marmots near the pass.
::`);
  const node = doc.nodes[0];
  if (!Array.isArray(node) || node[0] !== "trail-card") throw new Error("Missing card");
  const trail = readBlock(node);
  expect(
    trail.lists[0]?.items.map((item) => [
      item.children[0],
      readBlock(item.node).lists[0]?.items[0]?.children,
    ]),
  ).toEqual([
    ["Distance", [["strong", {}, "8"], " km"]],
    ["Climb", ["320 m"]],
  ]);
  expect(trail.quotes[0]?.text).toBe("Look for marmots near the pass.");
});
