import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visitParents } from "unist-util-visit-parents";
import type { ComarkPlugin, MarkdownExitPlugin } from "comark";
import { decodeHTML } from "entities";
import markdownItFootnote from "markdown-it-footnote";
import {
  createHtmlPlugins,
  dropHtml,
  tokenClass,
  type Token,
} from "../../../../shared/migration-html.ts";

type MarkdownExit = Parameters<MarkdownExitPlugin>[0];

/** Plain CommonMark: markdown-exit's GFM tables and strikethrough off, for chains that never used remark-gfm. */
export const commonmark = (): ComarkPlugin => ({
  name: "remark-to-comark:commonmark",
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

const literalParser = unified().use(remarkParse).use(remarkGfm);

function parsedLinks(source: string): LiteralLink[] {
  const links: LiteralLink[] = [];
  // A prefix keeps a text token's leading spaces or punctuation from opening a Markdown block.
  const input = `x ${source}`;
  visitParents(literalParser.parse(input), "link", (node) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined || /^[<[]/.test(input.slice(start))) return;
    links.push(literalLink(source, start - 2, end - 2, node.url));
  });
  return links;
}

// Text that can hold other Markdown, which decides what a literal link may touch: brackets, HTML, escapes, code, line starts.
const mayHoldMarkdown = /[\0\n\r<[\\`]/;

// The scanner below follows micromark-extension-gfm-autolink-literal, whose links are the only ones remark-gfm gives a position.
// An email, or where a `www.` or `http(s)://` link may start, each after a character that allows it.
const literalStart =
  /(?<![\w+./-])[\w+.-]+@[\w-]*(?:\.(?=[a-z\d])[\w-]+)+(?<=[a-z])(?![\w-]|\.[a-z\d])|(?<![^\t (*_\]~])(?<www>www\.)(?!$)|(?<![a-z])(?<protocol>https?:\/\/)/gi;
// Micromark reads UTF-16 units, so an emoji doesn't count as punctuation, and only ASCII controls stop a link.
const domainStart = /[^\s\p{P}\p{S}\p{Cc}]|[\x80-\x9f\u{10000}-\u{10FFFF}]/uy;
const domainPart = /(?:[^\s\p{P}\p{S}]|[-\u{10000}-\u{10FFFF}])+/uy;
/** Punctuation and character references that run up to the end of the link, so they stay out of it. */
const trail = /(?:[!"'),*.:;?_~\]]|&[a-z]+;)*(?:$|\s|(?<=\])\()/iy;
const pathStop = /[\s!"&'),*.:;?\]_~]/;

function matchesAt(pattern: RegExp, source: string, index: number): boolean {
  pattern.lastIndex = index;
  return pattern.test(source);
}

/** Where the domain from `index` ends, or -1 when one of its last two segments has an underscore. */
function domainEnd(source: string, index: number): number {
  let underscore = false;
  let previousUnderscore = false;
  while (index < source.length) {
    if (matchesAt(domainPart, source, index)) {
      index = domainPart.lastIndex;
      continue;
    }
    const char = source[index];
    if ((char !== "." && char !== "_") || matchesAt(trail, source, index)) break;
    if (char === "_") underscore = true;
    else {
      previousUnderscore = underscore;
      underscore = false;
    }
    index++;
  }
  return underscore || previousUnderscore ? -1 : index;
}

function pathEnd(source: string, index: number): number {
  let openParens = 0;
  for (; index < source.length; index++) {
    const char = source[index]!;
    const closes = char === ")" && openParens > 0;
    if (!closes && pathStop.test(char) && matchesAt(trail, source, index)) break;
    if (char === "(") openParens++;
    else if (char === ")") openParens--;
  }
  return index;
}

function literalLinks(source: string): LiteralLink[] {
  if (mayHoldMarkdown.test(source)) return parsedLinks(source);
  const links: LiteralLink[] = [];
  literalStart.lastIndex = 0;
  for (let found = literalStart.exec(source); found; found = literalStart.exec(source)) {
    const { index } = found;
    const { www, protocol } = found.groups!;
    if (!www && !protocol) {
      links.push(literalLink(source, index, literalStart.lastIndex, `mailto:${found[0]}`));
      continue;
    }
    const domain = www ? index : literalStart.lastIndex;
    const afterDomain =
      www || matchesAt(domainStart, source, domain) ? domainEnd(source, domain) : -1;
    if (afterDomain < 0) {
      literalStart.lastIndex = index + 1;
      continue;
    }
    const end = pathEnd(source, afterDomain);
    const text = source.slice(index, end);
    links.push(literalLink(source, index, end, www ? `http://${text}` : text));
    literalStart.lastIndex = end;
  }
  return links;
}

// What remark-gfm needs before it can link: `www.`, a `http(s)://` scheme, or an email (`mailto:` and `xmpp:` links hold one),
// which has an atext character before its `@` and a domain character after it.
const mayHoldLiteralLink = /www\.|https?:\/\/|[\w.+-]@[\w.-]/i;

/** Use the source parser's literal-link recognizer, including its TLD and scheme boundaries. */
export const gfmLinks = (): ComarkPlugin => ({
  name: "remark-to-comark:gfm-links",
  markdownItPlugins: [
    (md: MarkdownExit) => {
      const match = (source: string) =>
        mayHoldLiteralLink.test(source) ? literalLinks(source) : [];
      md.linkify.match = match;
      // markdown-it tests a whole inline's source, then each text token, then matches the ones that pass.
      md.linkify.test = (source) => mayHoldLiteralLink.test(source);
      md.linkify.matchAtStart = (source) => {
        // Inline protocol recognition needs only the first whitespace-delimited candidate.
        const first = match(source.match(/^\S*/)?.[0] ?? "")[0];
        return first?.index === 0 ? first : null;
      };
    },
  ],
});

interface FootnoteMeta {
  id: number;
  subId?: number;
  label?: string;
}

interface BlockState {
  src: string;
  bMarks: number[];
  tShift: number[];
  tokens: unknown[];
  env: { footnotes?: { refs?: Record<string, number> } };
}
type BlockRule = (state: BlockState, start: number, end: number, silent: boolean) => boolean;

interface InlineRulerHost {
  use: (plugin: unknown) => unknown;
  inline: {
    ruler: { disable: (name: string) => void; __rules__: { name: string }[]; __cache__: unknown };
  };
  block: { ruler: { __rules__: { name: string; fn: BlockRule }[]; __cache__: unknown } };
}

/**
 * GFM footnotes with remark-gfm's markup. markdown-it-footnote finds references and definitions with markdown-exit's
 * own block and inline rules, so definitions inside quotes and lists, lazy lines, escapes, and link definitions
 * behave as in CommonMark; its tokens are then rewritten into ones Comark's tree builder knows.
 */
export const footnotes = (): ComarkPlugin => ({
  name: "footnotes",
  // SAFETY: Comark runs these on its markdown-exit instance, a port of markdown-it that keeps the `__rules__` and `__cache__` markdown-it-footnote and this plugin reach into.
  markdownItPlugins: [
    (md: InlineRulerHost) => {
      md.use(markdownItFootnote);
      // `^[inline]` footnotes are a markdown-it extension that GFM doesn't have.
      md.inline.ruler.disable("footnote_inline");
      // A reference must win over Comark's `[span]`, which would otherwise read `[^a]` first.
      const rules = md.inline.ruler.__rules__;
      const [ref] = rules.splice(
        rules.findIndex((rule) => rule.name === "footnote_ref"),
        1,
      );
      const span = rules.findIndex((rule) => rule.name === "comark_inline_span");
      rules.splice(span >= 0 ? span : rules.findIndex((rule) => rule.name === "link"), 0, ref!);
      md.inline.ruler.__cache__ = null;
      // remark keeps the first definition of a label; markdown-it-footnote keeps the last. A repeat still consumes its
      // lines, so its text doesn't show up as a paragraph, but its tokens are dropped.
      const definition = md.block.ruler.__rules__.find((rule) => rule.name === "footnote_def")!;
      const original = definition.fn;
      definition.fn = (state, start, end, silent) => {
        if (silent) return original(state, start, end, silent);
        const at = state.bMarks[start]! + state.tShift[start]!;
        const label = /^\[\^([^\]\s]+)\]:/.exec(state.src.slice(at, at + 1000))?.[1];
        const repeated = label !== undefined && state.env.footnotes?.refs?.[`:${label}`] === -1;
        const before = state.tokens.length;
        const matched = original(state, start, end, silent);
        if (matched && repeated) state.tokens.length = before;
        return matched;
      };
      md.block.ruler.__cache__ = null;
    },
  ] as never,
  markdownItPost(state) {
    const tokens = state.tokens;
    if (!tokens.some((token) => token.type === "footnote_block_open")) return;
    const Token = tokenClass(tokens[0]!);
    const make = (
      type: string,
      tag: string,
      nesting: Token["nesting"],
      attrs?: [string, string][],
      content = "",
    ) => {
      const token = new Token(type, tag, nesting);
      if (attrs) token.attrs = attrs;
      token.content = content;
      return token;
    };
    const labels = new Map<number, string>();
    for (const token of tokens)
      if (token.type === "footnote_open")
        labels.set(token.meta!.id, (token.meta!.label ?? String(token.meta!.id + 1)).toLowerCase());
    const key = (meta: FootnoteMeta | null) => labels.get(meta!.id) ?? String(meta!.id + 1);
    const suffix = (meta: FootnoteMeta | null) => (meta!.subId ? `-${meta!.subId + 1}` : "");

    const out: Token[] = [];
    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index]!;
      if (token.children) {
        token.children = token.children.flatMap((ref) => {
          if (ref.type !== "footnote_ref") return [ref];
          return [
            make("sup_open", "sup", 1),
            make("link_open", "a", 1, [
              ["href", `#user-content-fn-${key(ref.meta)}`],
              ["id", `user-content-fnref-${key(ref.meta)}${suffix(ref.meta)}`],
              ["data-footnote-ref", ""],
              ["aria-describedby", "footnote-label"],
            ]),
            make("text", "", 0, undefined, String(ref.meta!.id + 1)),
            make("link_close", "a", -1),
            make("sup_close", "sup", -1),
          ];
        });
      }
      switch (token.type) {
        case "footnote_block_open": {
          const title = make("inline", "", 0, undefined, "Footnotes");
          title.children = [make("text", "", 0, undefined, "Footnotes")];
          out.push(
            make("mdc_block_slot_open", "section", 1, [
              ["data-footnotes", ""],
              ["class", "footnotes"],
            ]),
            make("heading_open", "h2", 1, [
              ["class", "sr-only"],
              ["id", "footnote-label"],
            ]),
            title,
            make("heading_close", "h2", -1),
            make("ordered_list_open", "ol", 1),
          );
          break;
        }
        case "footnote_block_close":
          out.push(
            make("ordered_list_close", "ol", -1),
            make("mdc_block_slot_close", "section", -1),
          );
          break;
        case "footnote_open":
          out.push(make("list_item_open", "li", 1, [["id", `user-content-fn-${key(token.meta)}`]]));
          break;
        case "footnote_close":
          out.push(make("list_item_close", "li", -1));
          break;
        case "footnote_anchor": {
          // Back links go at the end of the note's last paragraph, after a space.
          const backref = [
            make("text", "", 0, undefined, " "),
            make("link_open", "a", 1, [
              ["href", `#user-content-fnref-${key(token.meta)}${suffix(token.meta)}`],
              ["data-footnote-backref", ""],
              ["aria-label", `Back to reference ${token.meta!.id + 1}${suffix(token.meta)}`],
              ["class", "data-footnote-backref"],
            ]),
            make("text", "", 0, undefined, "↩"),
            ...(token.meta!.subId
              ? [
                  make("sup_open", "sup", 1),
                  make("text", "", 0, undefined, String(token.meta!.subId + 1)),
                  make("sup_close", "sup", -1),
                ]
              : []),
            make("link_close", "a", -1),
          ];
          // The note's last paragraph: link definitions after it (`reference` tokens) render nothing.
          let end = out.length - 1;
          while (out[end]?.type === "reference") end--;
          const last =
            out[end]?.type === "paragraph_close" && out[end - 1]?.type === "inline"
              ? out[end - 1]
              : out[end];
          if (last?.type === "inline") last.children?.push(...backref);
          else {
            // A note that ends in a code block or list gets its back links straight in the item, as remark-gfm does.
            const links = make("inline", "", 0);
            links.children = backref.slice(1);
            out.push(links);
          }
          break;
        }
        default:
          out.push(token);
      }
    }
    state.tokens = out;
  },
});

const { tightLists, closeInlineHtml, imageAlt, htmlWhitespace, htmlParagraphs, htmlEntities } =
  createHtmlPlugins({
    prefix: "remark-to-comark",
    decodeHtml: decodeHTML,
    tightListScope: "list-item",
  });

export {
  closeInlineHtml,
  dropHtml,
  htmlEntities,
  htmlParagraphs,
  htmlWhitespace,
  imageAlt,
  tightLists,
};
