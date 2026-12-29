import { describe, expect, it, vi } from "vite-plus/test";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visitParents } from "unist-util-visit-parents";
import { compare, comarkHtml, comarkSetup, gfmLinks, remarkHtml } from "./support/index.ts";

type LiteralLink = { index: number; lastIndex: number; url: string };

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

  it("links literals without parsing them again", async () => {
    const result = await convert("A [guide](https://example.com/guide) and www.example.com too.");
    expect(result.html).toContain('<a href="http://www.example.com">');
    expect(result.parses).toBe(0);
  });
});

describe("the literal link scanner", () => {
  const md = { linkify: {} as { match: (source: string) => LiteralLink[] } };
  (gfmLinks().markdownItPlugins![0] as unknown as (host: typeof md) => void)(md);
  const scan = (source: string) =>
    md.linkify.match(source).map(({ index, lastIndex, url }) => ({ index, lastIndex, url }));

  const parser = unified().use(remarkParse).use(remarkGfm);
  const remark = (source: string) => {
    const links: LiteralLink[] = [];
    visitParents(parser.parse(`x ${source}`), "link", ({ position, url }) => {
      if (position)
        links.push({
          index: position.start.offset! - 2,
          lastIndex: position.end.offset! - 2,
          url,
        });
    });
    return links;
  };

  it.each<[string, string[]]>([
    ["https://a.b/c_(d)", ["https://a.b/c_(d)"]],
    ["(https://a.b/c_(d))", ["https://a.b/c_(d)"]],
    ["https://a.b/c)d) e", ["https://a.b/c)d"]],
    ["https://a.b/c&amp; https://a.b/c&copy;.", ["https://a.b/c", "https://a.b/c"]],
    ["https://a.b/?c&d=1; https://a.b/&a1;", ["https://a.b/?c&d=1", "https://a.b/&a1"]],
    ["https://a.b/c?!.,:*_~\"'", ["https://a.b/c"]],
    ["https://a.b/c?!d", ["https://a.b/c?!d"]],
    ["https://a.b](c)", ["https://a.b"]],
    ["https://a_b.c.d https://a.b_c.d https://a.b_c", ["https://a_b.c.d"]],
    ["https://localhost https://-a.b https://.a", ["https://localhost"]],
    ["foohttps://a.b 1https://a.b https://a_b.chttps://c.d", ["https://a.b"]],
    ["foowww.a.b /www.a.b ~www.a.b", ["http://www.a.b"]],
    ["www. www.. www", ["http://www", "http://www"]],
    ["mailto:a@b.c xmpp:a@b.c/d", ["mailto:a@b.c", "mailto:a@b.c"]],
    ["a@b_c a@b.c_ a@b.c- a@b.c1 a@b", []],
    ["a@b.c. a+b-c_d.e@f_g.h /a@b.c", ["mailto:a@b.c", "mailto:a+b-c_d.e@f_g.h"]],
    ["a@b@c.d", ["mailto:b@c.d"]],
    ["https://點看.com。 https://😀.com https://。a", ["https://點看.com。", "https://😀.com"]],
  ])("reads %s as remark does", (source, urls) => {
    expect(scan(source).map((link) => link.url)).toEqual(urls);
    expect(scan(source)).toEqual(remark(source));
  });

  it("agrees with remark on generated text", () => {
    const parts =
      "https:// HTTP:// http:/ www. WWW. www mailto: xmpp: /r @ a@b.co a+x@c-d.e foo@b_c.d a.b a_b.c a.b_c x 1 _ - . / ? & &amp; &a1; ; ( ) [ ] ]( ! \" ' * , : ~ < > \\ ` é 點 。 😀"
        .split(" ")
        .concat(" ", " ", "\t", " ", "\n", "\u0001");
    let seed = 1;
    const random = (limit: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % limit;
    };
    for (let count = 0; count < 3000; count++) {
      const source = Array.from({ length: 2 + random(9) }, () => parts[random(parts.length)]).join(
        "",
      );
      const expected = remark(source).filter(({ index }) => !/[<[]/.test(source[index]!));
      expect(scan(source), JSON.stringify(source)).toEqual(expected);
    }
  });
});
