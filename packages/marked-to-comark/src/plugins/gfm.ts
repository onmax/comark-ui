import { Lexer, type Tokens } from "marked";
import type { ComarkPlugin, MarkdownExitPlugin } from "comark";
import { decodeHTML } from "entities";
import { createHtmlPlugins, dropHtml } from "../../../../shared/migration-html.ts";

type MarkdownExit = Parameters<MarkdownExitPlugin>[0];

/** Plain CommonMark: markdown-exit's GFM tables and strikethrough off, for chains that never used remark-gfm. */
export const commonmark = (): ComarkPlugin => ({
  name: "marked-to-comark:commonmark",
  markdownItPlugins: [(md: MarkdownExit) => md.disable(["table", "strikethrough"])],
});

type LiteralLink = NonNullable<ReturnType<MarkdownExit["linkify"]["match"]>>[number];

function literalLink(source: string, index: number, lastIndex: number, url: string): LiteralLink {
  const raw = source.slice(index, lastIndex);
  return {
    index,
    lastIndex,
    url,
    raw,
    text: raw,
    schema: url.match(/^[a-z][a-z\d+.-]*:/i)?.[0] ?? "",
  };
}

function literalLinks(source: string): LiteralLink[] {
  const links: LiteralLink[] = [];
  let start = 0;
  for (const token of Lexer.lexInline(source, { gfm: true })) {
    const end = start + token.raw.length;
    if (token.type === "link" && !/^[<[]/.test(token.raw)) {
      // SAFETY: lexInline runs without extensions, so a link token is Marked's built-in link.
      const link = token as Tokens.Link;
      links.push(literalLink(source, start, end, link.href));
    }
    start = end;
  }
  return links;
}

/** Use the source parser's literal-link recognizer, including its TLD and scheme boundaries. */
export const gfmLinks = (): ComarkPlugin => ({
  name: "marked-to-comark:gfm-links",
  markdownItPlugins: [
    (md: MarkdownExit) => {
      let previous = "";
      let links: LiteralLink[] = [];
      const match = (source: string) => {
        if (source !== previous) {
          previous = source;
          links = /www\.|(?:https?|ftp):\/\/|@|(?:mailto|xmpp):/i.test(source)
            ? literalLinks(source)
            : [];
        }
        return links;
      };
      md.linkify.match = match;
      md.linkify.test = (source) => match(source).length > 0;
      md.linkify.matchAtStart = (source) => {
        // Inline protocol recognition needs only the first whitespace-delimited candidate.
        const first = match(source.match(/^\S*/)?.[0] ?? "")[0];
        return first?.index === 0 ? first : null;
      };
    },
  ],
});

const {
  fromHtmlBlock,
  tightLists,
  closeInlineHtml,
  imageAlt,
  htmlWhitespace,
  htmlParagraphs,
  htmlEntities,
} = createHtmlPlugins({
  prefix: "marked-to-comark",
  decodeHtml: decodeHTML,
  tightListScope: "list-item",
  preserveTagNewlines: true,
  preserveBreakTags: true,
  skipRawEntities: true,
});

export {
  closeInlineHtml,
  dropHtml,
  fromHtmlBlock,
  htmlEntities,
  htmlParagraphs,
  htmlWhitespace,
  imageAlt,
  tightLists,
};
