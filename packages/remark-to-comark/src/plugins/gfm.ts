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

function literalLinks(source: string): LiteralLink[] {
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
