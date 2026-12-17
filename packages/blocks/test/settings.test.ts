import { parseMarkdown } from "comark";
import { expect, it } from "vite-plus/test";
import { defineBlocks } from "../src/index.ts";

const card = { label: "Card", description: "Start with a heading." };
const cards = defineBlocks({
  card: {
    ...card,
    props: {
      href: { type: "string", format: "url" },
      icon: { type: "string", format: "id" },
      tone: { type: "string", options: ["dark", "light"] },
      featured: { type: "boolean" },
      count: { type: "number" },
      ":author": { type: "string", format: "reference" },
    },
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

it("rejects open settings in definitions and invalid defaults before insertion", () => {
  // @ts-expect-error Prose belongs in the body.
  expect(() => defineBlocks({ card: { ...card, props: { title: { type: "string" } } } })).toThrow(
    "Markdown",
  );
  // @ts-expect-error Repeat items with a Markdown list or nested blocks.
  expect(() => defineBlocks({ card: { ...card, props: { items: { type: "json" } } } })).toThrow(
    "Markdown",
  );
  expect(() =>
    defineBlocks({
      card: {
        ...card,
        props: {
          tone: { type: "string", options: ["quiet"], default: "loud" },
        },
      },
    }),
  ).toThrow("card.tone");
});
