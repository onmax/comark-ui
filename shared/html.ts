import { escapeHtml } from "comark/utils";
import { rawText } from "./text.ts";

/** A value as the inside of a double-quoted HTML attribute. */
export const attr = (value: unknown): string => escapeHtml(rawText(value), { '"': "&quot;" });

/** Keep script bodies invariant when Comark indents their native HTML ancestors.
 * U+2028 is a JavaScript line terminator, but HTML formatting only indents LF lines.
 * Unlike joining lines, this preserves line comments and automatic semicolon insertion.
 */
export function inlineScript(source: string): string {
  const body = source.replace(/\r\n?|\n/g, "\u2028");
  // ComarkHtml can skip a running script only when the host kept it as a standalone script.
  return `${body}/*comark:${body.length}*/`;
}

/**
 * Markup a document carries once, such as a block's styles or script: the function it returns gives `markup` the first
 * time a render calls it and an empty string after. Each render gets a fresh `state.context`, which is what it keys on.
 */
export function once(markup: string): (state: { context: object }) => string {
  const seen = new WeakSet<object>();
  return ({ context }) => {
    if (seen.has(context)) return "";
    seen.add(context);
    return markup;
  };
}
