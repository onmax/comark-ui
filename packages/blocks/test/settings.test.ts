import { parseMarkdown } from "comark";
import * as m from "markshape";
import { expect, it } from "vite-plus/test";
import { defineBlocks } from "../src/index.ts";

const card = { label: "Card", description: "Start with a heading." };
const cards = defineBlocks({
  card: {
    ...card,
    schema: m.block("card", {
      props: {
        href: m.optional(m.pipe(m.string(), m.url())),
        icon: m.optional(
          m.pipe(m.string(), m.pattern(/^[\w-]+$/, 'Use icon="walk" on the fence.')),
        ),
        tone: m.optional(m.picklist(["dark", "light"])),
        featured: m.optional(m.boolean()),
        count: m.optional(m.number()),
        author: m.optional(m.bound()),
      },
      fragments: { body: m.rest() },
    }),
  },
});

it("keeps typed settings and references separate from a link in prose", async () => {
  const doc = await parseMarkdown(
    `::card{href="/trip" icon="map-pin" tone="dark" :count="0" :featured="false" :author="frontmatter.authors.0"}
## **New** routes

Read [the map](/map).
::`,
    { plugins: [cards.plugin] },
  );
  expect(doc.meta.issues).toEqual([]);
  expect(doc.nodes[0]).toMatchObject({
    1: { href: "/trip", ":author": "frontmatter.authors.0" },
    3: ["p", {}, "Read ", ["a", { href: "/map" }, "the map"], "."],
  });
});

it.each([
  ['title="Hello"', "Markdown body"],
  [":items='[1,2]'", "Markdown body"],
  ['tone="purple"', 'tone="dark" or tone="light"'],
  ['href="Free **text**"', 'href="/walk"'],
  ['icon="My icon"', 'icon="walk"'],
  ['count="three"', ':count="1"'],
  ['featured="never"', ':featured="true"'],
  [':author="1e3"', ':author="frontmatter.author"'],
  [':author="-42"', ':author="frontmatter.author"'],
  [':author="1.5"', ':author="frontmatter.author"'],
  [':author="a sentence"', ':author="frontmatter.author"'],
])("reports %s with a correction and leaves the document intact", async (attrs, fix) => {
  const md = `::card{${attrs}}\n## **New** routes\n::`;
  const doc = await parseMarkdown(md, { plugins: [cards.plugin] });
  expect(doc.meta.issues).toEqual([expect.stringContaining(fix)]);
  expect(doc.nodes).toEqual((await parseMarkdown(md)).nodes);
});

it.each([`5'`, '6"', `5' 6"`])("can parse the suggested correction for %s", async (size) => {
  const page = defineBlocks({
    card: {
      ...card,
      schema: m.block("card", { props: { size: m.optional(m.picklist([size])) } }),
    },
  });
  const plugins = [page.plugin];
  const doc = await parseMarkdown('::card{size="bad"}\n::', { plugins });
  const issue = String(doc.meta.issues[0]);
  const fix = issue.split("Use ")[1];
  const md = issue.includes("YAML props")
    ? `::card\n---\n${fix?.split(" in the YAML")[0]}\n---\n::`
    : `::card{${fix?.split(" on the fence")[0]}}\n::`;
  const corrected = await parseMarkdown(md, { plugins });
  expect(corrected.nodes[0]).toMatchObject({ 1: { size } });
  expect(corrected.meta.issues).toEqual([]);
});

it("reports a prop the schema requires and a literal where a reference belongs", async () => {
  const page = defineBlocks({
    card: {
      ...card,
      schema: m.block("card", {
        props: { tone: m.picklist(["dark", "light"]), author: m.optional(m.bound(m.string())) },
      }),
    },
  });
  const source = '---\nauthors: [Ada]\ncount: 3\n---\n\n::card{author="Ada"}\n::\n\n';
  const doc = await parseMarkdown(
    source +
      '::card{tone="dark" :author="frontmatter.authors.0"}\n::\n\n::card{tone="dark" :author="frontmatter.count"}\n::',
    { plugins: [page.plugin] },
  );
  expect(doc.meta.issues).toEqual([
    '`::card` 1: Use :author="frontmatter.author" on the fence.',
    '`::card` 1: Use tone="dark" or tone="light" on the fence.',
    '`::card` 3: Use :author="frontmatter.author" on the fence.',
  ]);
  expect(Object.values(doc.meta.issueRules)).toEqual(Array(3).fill("comark/blocks/invalid-prop"));
});

it("reads the props of every shape of a variant and fills the slots of the one written", async () => {
  const page = defineBlocks({
    card: {
      ...card,
      schema: m.block(
        "card",
        m.variant("kind", [
          {
            props: { kind: m.picklist(["note"]), tone: m.optional(m.picklist(["dark"])) },
            fragments: { title: m.heading(), body: m.rest() },
          },
          { props: { kind: m.picklist(["quote"]) }, fragments: { title: m.quote() } },
        ]),
      ),
    },
  });
  expect(page.componentInfo.card).toMatchObject({
    props: { kind: { options: ["note", "quote"] }, tone: { options: ["dark"] } },
    content: { title: { required: true } },
  });
  const doc = await parseMarkdown(
    '::card{kind="note" tone="dark"}\n## Walk\n::\n\n::card{kind="quote"}\n> Slow\n::\n\n::card{kind="map"}\n::\n\n::card{kind="quote" tone="dark"}\n::',
    { plugins: [page.plugin] },
  );
  expect(doc.nodes[0]).toMatchObject({ 2: ["template", { name: "title" }, "Walk"] });
  expect(doc.nodes[1]).toMatchObject({
    2: ["template", { name: "title" }, ["blockquote", {}, "Slow"]],
  });
  expect(doc.meta.issues).toEqual([
    '`::card` 3: Use kind="note" or kind="quote" on the fence.',
    "`::card` 4: Remove the `tone` prop and write its content in the Markdown body.",
    "`::card` 4: Add a quote for the `title` slot.",
  ]);
});

it("takes a description and a first value from the settings and the rest from the schema", async () => {
  const page = defineBlocks({
    card: {
      ...card,
      props: {
        tone: { description: "How loud the card is." },
        author: { default: "frontmatter.author" },
      },
      schema: m.block("card", {
        props: { tone: m.optional(m.picklist(["dark", "light"]), "dark"), author: m.bound() },
      }),
    },
  });
  expect(page.componentInfo.card.props).toEqual({
    tone: {
      type: "string",
      options: ["dark", "light"],
      default: "dark",
      description: "How loud the card is.",
    },
    ":author": { type: "string", format: "reference", default: "frontmatter.author" },
  });
  expect(await page.create("card")).toBe('::card{tone="dark" :author="frontmatter.author"}\n::');
});

it("rejects a schema named after another block and settings for a prop the schema lacks", () => {
  expect(() =>
    defineBlocks({ card: { ...card, schema: m.block("note", { fragments: { body: m.rest() } }) } }),
  ).toThrow('Name the schema of card "card" instead of "note"');
  // The old form of a prop: its type now belongs to the schema.
  expect(() =>
    // @ts-expect-error A setting has no type.
    defineBlocks({ card: { ...card, props: { count: { type: "number", default: 1 } } } }),
  ).toThrow("Declare card.count in the props of its schema.");
});

it("rejects open props in definitions and invalid defaults before insertion", () => {
  const define = (props: Parameters<typeof m.block>[1] extends infer S ? S : never) =>
    defineBlocks({ card: { ...card, schema: m.block("card", props) } });
  expect(() => define({ props: { title: m.string() } })).toThrow("Markdown");
  expect(() =>
    define({ props: { tone: m.optional(m.picklist(["quiet"]), "loud" as "quiet") } }),
  ).toThrow("card.tone");
  expect(() =>
    defineBlocks({
      card: {
        ...card,
        props: { author: { default: "a sentence" } },
        schema: m.block("card", { props: { author: m.bound() } }),
      },
    }),
  ).toThrow("card.author");
});
