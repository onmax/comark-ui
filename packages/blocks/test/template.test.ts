import { parseMarkdown } from "comark";
import * as m from "markshape";
import { expect, it } from "vite-plus/test";
import { defineBlocks } from "../src/index.ts";

const guide = { label: "Guide", description: "Start with a heading." };

it("shares the template's Markdown with the catalog and insert menu", async () => {
  const page = defineBlocks({
    guide: {
      ...guide,
      template: `
        ## **Event**

        - Session
          - Demo

        Example

            code

        ~~~text
          keep
        ~~~
      `,
      schema: m.block("guide", { fragments: { title: m.heading(), body: m.richText() } }),
    },
  });
  const body = "## **Event**\n\n- Session\n  - Demo\n\nExample\n\n    code\n\n~~~text\n  keep\n~~~";
  expect(page.componentInfo.guide.template).toBe(body);
  const markdown = await page.create("guide");
  expect(markdown).toBe(`::guide\n${body}\n::`);
  const doc = await parseMarkdown(markdown, { plugins: [page.plugin] });
  expect(doc.meta.issues).toEqual([]);
  expect(doc.nodes[0]).toMatchObject({
    2: ["template", { name: "title" }, ["strong", {}, "Event"]],
    3: ["ul", {}, ["li", {}, "Session", ["ul", {}, ["li", {}, "Demo"]]]],
    5: ["pre", {}, ["code", {}, "code"]],
    6: ["pre", { language: "text" }, ["code", expect.anything(), "  keep"]],
  });
});

it("keeps a heading and list in a template written with four-space indentation", async () => {
  const template = "\n            ## **Hi** you\n\n            - Session\n        ";
  const page = defineBlocks({ guide: { ...guide, template } });
  expect(page.componentInfo.guide.template).toBe("## **Hi** you\n\n- Session");
  const doc = await parseMarkdown(await page.create("guide"));
  expect(doc.nodes[0]).toMatchObject({
    2: ["h2", expect.anything(), ["strong", {}, "Hi"], " you"],
    3: ["ul", {}, ["li", {}, "Session"]],
  });
});

it("keeps hard breaks and blank lines inside the template", async () => {
  const template = "\r\n    One  \r\n    Two\r\n\r\n\r\n    Three  \r\n  ";
  const page = defineBlocks({ guide: { ...guide, template } });
  const body = "One  \nTwo\n\n\nThree  ";
  expect(page.componentInfo.guide.template).toBe(body);
  expect(await page.create("guide")).toBe(`::guide\n${body}\n::`);
});

it("leaves same-line templates and explicit bodies as written", async () => {
  const template = "    code\n    more";
  const page = defineBlocks({ guide: { ...guide, template } });
  expect(await page.create("guide")).toBe(`::guide\n${template}\n::`);
  const body = "\n    code\n  ";
  expect(await page.create("guide", body)).toBe(`::guide\n${body}\n::`);
});
