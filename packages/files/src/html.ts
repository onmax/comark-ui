import type { Node, NodeHandler } from "comark";
import { escapeHtml } from "comark/utils";
import { views } from "./client.ts";
import { browse } from "../../../shared/browser.ts";
import { iconHtml, iconStyles } from "comark-icon/html";
import { css } from "./styles.ts";
import { attr, inlineScript, once } from "../../../shared/html.ts";
import { rawText } from "../../../shared/text.ts";

export { default } from "./index.ts";
export type { FilesMeta, FilesOptions } from "./index.ts";

const inline = inlineScript(`(${browse.toString()})();(${views.toString()})("")`);

// The styles come inline before the script, so the script has nothing to add.
/**
 * The inline scripts this renderer writes, each exactly as it goes in its `<script>`. They're the same on every
 * render, so a page with a strict Content Security Policy can allow them by hash or add its nonce.
 */
export const scripts: string[] = [inline];

/** The files script as one inline `<script>`, once per render. */
export const runtime = once(`<style data-comark-files>${css}</style><script>${inline}</script>`);

// The browser's own elements are written here, not left to Comark's renderer, which indents every line inside the
// elements it draws, the lines of a `pre` included. Only a file's prose and code go through it, with no wrapper to indent.
async function draw(node: Node, state: Parameters<NodeHandler>[1]): Promise<string> {
  if (!Array.isArray(node)) return escapeHtml(node);
  const [tag, attrs, ...children] = node;
  if (tag === "files-icon") return icon(node, state);
  const classes = rawText(attrs.class);
  const inner =
    classes === "cfs-prose" || classes === "cfs-source"
      ? await state.flow(["div", {}, ...children], state)
      : (await Promise.all(children.map((child) => draw(child, state)))).join("");
  const written = Object.entries(attrs)
    .filter(([name]) => name !== "$")
    .map(([name, value]) =>
      value === "" || value === true ? ` ${name}` : ` ${name}="${attr(value)}"`,
    )
    .join("");
  return `<${tag}${written}>${inner}</${tag}>`;
}

const files: NodeHandler = async (node, state) => {
  const [, attrs, ...children] = node;
  const inner = (await Promise.all(children.map((child) => draw(child, state)))).join("");
  return `<div class="cfs" id="${attr(attrs.uid)}" data-comark-frame data-wide>${inner}</div>${runtime(state)}`;
};

const icon: NodeHandler = ([, attrs], state) =>
  // SAFETY: the parse plugin writes `image`, `ratio`, and `mask` as comark-icon's `IconData`.
  `${iconStyles(state)}${iconHtml({ image: attr(attrs.image), ratio: attr(attrs.ratio), mask: attrs.mask })}`;

/** The HTML renderer for `::files`. Pass it as `components`. */
export const components: Record<"files" | "files-icon", NodeHandler> = {
  files,
  "files-icon": icon,
};
