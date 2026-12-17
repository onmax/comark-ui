import { parseMarkdown } from "comark";
import { expect, it } from "vite-plus/test";
import { defineBlocks, readBlock, readComponentProp, writeComponentProp } from "../src/index.ts";

const page = defineBlocks({
  "trail-guide": {
    label: "Trail guide",
    description: "Start with a heading and list the routes.",
    props: {
      tone: { type: "string", default: "quiet", options: ["quiet", "bright"] },
      ":guide": { type: "string", default: "frontmatter.guides.0" },
      distance: { type: "number", default: 0 },
      featured: { type: "boolean", default: false },
    },
    template: "## **New** routes\n\n- [Walk](/walk)\n- [Ride](/ride)",
    content: {
      headline: { from: "heading", required: true },
      routes: { from: "list" },
    },
    setup({ links, issue }) {
      if (!links.length) issue("Add a link to a route.");
    },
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
      ["li", {}, ["a", { href: "/walk" }, "Walk"]],
      ["li", {}, ["a", { href: "/ride" }, "Ride"]],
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

it("maps a later heading and keeps the first heading in the body", async () => {
  const section = defineBlocks({
    guide: {
      label: "Guide",
      description: "Use the second heading as the subtitle.",
      content: { subtitle: { from: "heading", index: 1, required: true } },
    },
  });
  const doc = await parseMarkdown("::guide\n## Map\n\n### *North*\n::", {
    plugins: [section.plugin],
  });
  expect(doc.nodes[0]).toMatchObject({
    2: ["h2", expect.anything(), "Map"],
    3: ["template", { name: "subtitle" }, ["em", {}, "North"]],
  });
  expect(doc.meta.issues).toEqual([]);
});

it("rejects a name that Comark would rewrite before matching the plugin", () => {
  expect(() => defineBlocks({ FieldNote: { label: "Note", description: "A note." } })).toThrow(
    'Use a lowercase Comark tag such as "field-note" instead of "FieldNote".',
  );
});

it.each(["hello\nworld", `It's "new"`])(
  "preserves %j without adding text to the body",
  async (title) => {
    const notes = defineBlocks({
      "field-note": {
        label: "Note",
        description: "A note.",
        props: { title: { type: "string", default: title } },
        content: { headline: { from: "heading", required: true } },
      },
    });
    const md = await notes.create("field-note", "## Routes");
    const doc = await parseMarkdown(md, { plugins: [notes.plugin] });
    expect(doc.nodes).toEqual([
      ["field-note", { title }, ["template", { name: "headline" }, "Routes"]],
    ]);
    expect(doc.meta.issues).toEqual([]);
  },
);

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
