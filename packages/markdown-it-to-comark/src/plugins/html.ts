import type { ComarkPlugin } from "comark";
import { decodeHTML } from "entities";
import {
  createHtmlPlugins,
  VOID_HTML_TAGS,
  type Token,
} from "../../../../shared/migration-html.ts";

const {
  fromHtmlBlock,
  tightLists,
  closeInlineHtml,
  imageAlt: baseImageAlt,
  htmlWhitespace,
  htmlParagraphs,
  htmlEntities,
} = createHtmlPlugins({
  prefix: "markdown-it-to-comark",
  decodeHtml: decodeHTML,
  tightListScope: "non-mdc",
});

export { closeInlineHtml, htmlEntities, htmlParagraphs, htmlWhitespace, tightLists };

/**
 * An HTML block stays out of a paragraph, as markdown-it writes it. Comark's html plugin wraps each one in a paragraph
 * and unwraps it again only when everything in it is an element, so a block with a comment or a space between
 * elements (`<h3>…</h3>\n<p>…</p>`) keeps a `<p>` around it. Registered after html(): a block whose tags balance loses
 * the paragraph; one that leaves a tag open keeps it, since Comark nests the following blocks through it.
 */
export const htmlBlocks = (): ComarkPlugin => ({
  name: "markdown-it-to-comark:html-blocks",
  markdownItPost(state) {
    const tokens = state.tokens;
    const drop = new Set<number>();
    for (let index = 1; index + 1 < tokens.length; index++) {
      const inline = tokens[index]!;
      if (
        inline.type !== "inline" ||
        !fromHtmlBlock(inline) ||
        tokens[index - 1]!.type !== "paragraph_open" ||
        tokens[index + 1]!.type !== "paragraph_close"
      )
        continue;
      const open: string[] = [];
      let balanced = true;
      for (const child of inline.children ?? []) {
        if (child.type !== "html_inline") continue;
        if (child.content.startsWith("<!--")) continue;
        // The name only: a quoted `>` in an attribute would end a pattern over the whole tag early.
        const tag = /^<(\/?)([A-Za-z][\w-]*)/.exec(child.content.trim());
        if (!tag) {
          balanced = false;
          continue;
        }
        const name = tag[2]!.toLowerCase();
        if (VOID_HTML_TAGS.has(name) || /\/\s*>$/.test(child.content.trim())) continue;
        if (!tag[1]) open.push(name);
        else if (open.at(-1) === name) open.pop();
        else balanced = false;
      }
      if (!balanced || open.length) continue;
      drop.add(index - 1);
      drop.add(index + 1);
    }
    if (drop.size) state.tokens = tokens.filter((_, index) => !drop.has(index));
  },
});

/** An image's alt text as markdown-it writes it: the text of what its label parsed to, without the markup. */
function altText(tokens: Token[]): string {
  return tokens
    .map((token) =>
      token.type === "image"
        ? altText(token.children ?? [])
        : token.type === "softbreak" || token.type === "hardbreak"
          ? "\n"
          : ["text", "html_inline", "html_block"].includes(token.type)
            ? token.content
            : "",
    )
    .join("");
}

/**
 * Images get markdown-it's alt text: Comark writes the label as typed (`**hi**`), markdown-it the text it parses to
 * (`hi`). An empty `alt` stays, since it marks the image decorative and Comark drops it.
 */
export const imageAlt = (): ComarkPlugin => ({
  ...baseImageAlt(),
  markdownItPost(state) {
    const visit = (tokens: Token[]) => {
      for (const token of tokens) {
        if (token.type === "image" && token.children) token.content = altText(token.children);
        if (token.children) visit(token.children);
      }
    };
    visit(state.tokens);
  },
});
