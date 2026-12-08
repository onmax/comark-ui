import type { NodeHandler } from "comark";
import { RAIL_TAG } from "./index.ts";
import { start } from "./script.ts";
import { css } from "./styles.ts";
import { rawText } from "../../../shared/text.ts";
import { attr, inlineScript, once } from "../../../shared/html.ts";

export { default, RAIL_TAG } from "./index.ts";
export type {
  OutlineMeta,
  OutlineOptions,
  RailAttributes,
  RailOptions,
  TocAttributes,
} from "./index.ts";

/**
 * The side outline's script, exactly as the HTML renderer inlines it in a `<script>`, so a page with a strict
 * Content-Security-Policy can hash it.
 */
export const railScript = inlineScript(`(${start.toString()})()`);

/**
 * The inline scripts this renderer writes, each exactly as it goes in its `<script>`. They're the same on every
 * render, so a page with a strict Content Security Policy can allow them by hash or add its nonce.
 */
export const scripts: string[] = [railScript];

const scriptTag = once(`<script>${railScript}</script>`);

const styles = once(`<style data-comark-outline>${css}</style>`);

const toc: NodeHandler = async ([, attrs, ...children], state) => {
  if (!children.length) return "";
  const title = rawText(attrs.title);
  const list = (await Promise.all(children.map((child) => state.one(child, state)))).join("");
  return `${styles(state)}<nav class="cto" aria-label="${attr(title || "Contents")}">${title ? `<p class="cto-title">${attr(title)}</p>` : ""}${list}</nav>`;
};

const rail: NodeHandler = async ([, attrs, ...children], state) => {
  const title = attr(rawText(attrs.title));
  const list = (await Promise.all(children.map((child) => state.one(child, state)))).join("");
  const script = scriptTag(state);
  return `${styles(state)}<nav class="cto cto-rail" aria-label="${title}"><button type="button" class="cto-title" aria-expanded="true">${title}</button>${list}</nav>${script}`;
};

/**
 * The HTML renderers for `::toc` and the side outline. Pass them as `components`; they inline the styles, and the side
 * outline's script, once per document.
 */
export const components: Record<"toc" | typeof RAIL_TAG, NodeHandler> = {
  toc,
  [RAIL_TAG]: rail,
};
