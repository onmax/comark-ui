import { renderHtml, renderHtmlFromDocument } from "@comark/html";
import { createMarkdownParser } from "comark";
import { markedHighlight as original } from "marked-highlight";
import { describe, expect, it } from "vite-plus/test";
import { markedHighlight } from "../src/plugins/index.ts";
import { comarkHtml, comarkSetup, compare, markedHtml } from "./support/index.ts";

// A highlighter like highlight.js: keywords in spans, the rest escaped.
const highlight = (code: string, lang: string) =>
  code
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(
      /\b(const|return|function)\b/g,
      `<span class="hljs-keyword" data-lang="${lang}">$1</span>`,
    );

const documents = [
  "```js\nconst a = 1 < 2;\nreturn a;\n```\n",
  "```ts title=a.ts\nfunction f() {}\n```\n",
  "```\nplain & text\n```\n",
  "- item\n\n  ```js\n  const nested = true;\n  ```\n",
];

describe("markedHighlight", () => {
  it.each([
    [{ highlight }],
    [{ highlight, langPrefix: "hljs language-" }],
    [{ highlight, emptyLangClass: "hljs" }],
    [{ async: true, highlight: async (code: string, lang: string) => highlight(code, lang) }],
  ])("renders what marked with marked-highlight renders: %o", async (options) => {
    for (const markdown of documents) {
      // SAFETY: each case is a valid marked-highlight options object; the union only defeats its overloads.
      const expected = await new (
        await import("marked")
      ).Marked(original(options as never)).parse(markdown);
      const actual = await comarkHtml(
        markdown,
        comarkSetup({ plugins: [markedHighlight(options)] }),
      );
      expect(compare(expected, actual).differences, markdown).toEqual([]);
    }
  });

  it("leaves code a highlighter returns unchanged as text", async () => {
    const markdown = "```js\na < b\n```\n";
    const options = { highlight: (code: string) => code };
    expect(
      compare(
        markedHtml(markdown, {}, [original(options)]),
        await comarkHtml(markdown, comarkSetup({ plugins: [markedHighlight(options)] })),
      ).equal,
    ).toBe(true);
  });

  it("keeps a highlighter's line breaks and quoted attributes, and hands it the fence's whole info", async () => {
    const options = {
      highlight: (code: string, lang: string, info: string) =>
        `<span title="a>b">x</span><br>y ${info}`,
    };
    for (const markdown of [
      "```js {1} [a.ts] title=x\ncode\n```\n",
      "```js marked-to-comark-info=100%\ncode\n```\n",
      "```[1]\ncode\n```\n",
      "```\nz\n```\n",
    ]) {
      const expected = await new (await import("marked")).Marked(original(options)).parse(markdown);
      expect(
        compare(
          expected,
          await comarkHtml(markdown, comarkSetup({ plugins: [markedHighlight(options)] })),
        ).differences,
      ).toEqual([]);
    }
  });

  it("keeps highlighted code when a stream reuses completed blocks", async () => {
    const plugins = [markedHighlight((code) => `<span>${code}</span>`)];
    const parse = createMarkdownParser({ plugins });
    let markdown = "```js\nfirst\n```\n\n    second\n";
    for (const chunk of ["", "\nMore.\n", "\nDone.\n"]) {
      markdown += chunk;
      const document = await parse(markdown, { streaming: true });
      const html = await renderHtmlFromDocument(document);
      expect(html).toContain("<span>first</span>");
      expect(html).toContain("<span>second</span>");
    }
  });

  it("draws through the real renderer", async () => {
    expect(
      await renderHtml(documents[0]!, {
        ...comarkSetup({ plugins: [markedHighlight({ highlight })] }).options,
        plugins: comarkSetup({ plugins: [markedHighlight({ highlight })] }).plugins,
      }),
    ).toContain('<span class="hljs-keyword" data-lang="js">const</span>');
  });
});
