import { describe, expect, it, vi } from "vite-plus/test";
import { compare, comarkHtml, comarkSetup, remarkHtml } from "./support/index.ts";

const parses = vi.hoisted(() => ({ count: 0 }));

vi.mock("remark-parse", async (importOriginal) => {
  const original = await importOriginal<typeof import("remark-parse")>();
  return {
    default: function (this: { parser: (...args: never[]) => unknown }) {
      original.default.call(this as never);
      const parser = this.parser;
      this.parser = (...args) => {
        parses.count++;
        return parser(...args);
      };
    },
  };
});

const convert = async (markdown: string) => {
  const before = parses.count;
  const html = await comarkHtml(markdown, comarkSetup());
  return { html, parses: parses.count - before };
};

describe("gfm literal links", () => {
  it.each([
    "HTTPS://EXAMPLE.COM/Path and Http://example.com",
    "WWW.example.com and Www.example.org",
    "_www.example.com and foo_www.example.com",
    "a+b@example.com, a.b_c-d@example.co.uk and A@B.COM",
    "(www.example.com/a_(b)). https://example.com/x, mail@example.com!",
    "Zażółć www.example.com/żółć, 日本@example.com and x@日本.jp",
    "*www.example.com* _https://example.com_ **me@example.com**",
    "foo_@example.com and _foo@example.com_ and x@.com",
    "mailto:me@example.com xmpp:me@example.com/room and ftp://example.com",
    "a @mention, a lone @ and an @-handle next to www. and https:// only",
  ])("links %s as remark does", async (markdown) => {
    expect(compare(await remarkHtml(markdown), (await convert(markdown)).html).differences).toEqual(
      [],
    );
  });

  it("does not parse prose whose only URLs are link destinations", async () => {
    const prose =
      "A **bold** claim, with `code`, a [link](https://example.com/guide) and *emphasis*.\n";
    expect((await convert(prose.repeat(5))).parses).toBe(0);
  });

  it("parses only the text that can hold a link, once", async () => {
    const result = await convert("A [guide](https://example.com/guide) and www.example.com too.");
    expect(result.html).toContain('<a href="http://www.example.com">');
    expect(result.parses).toBe(1);
  });
});
