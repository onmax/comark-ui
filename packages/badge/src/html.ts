import type { NodeHandler } from "comark";
import { escapeHtml } from "comark/utils";
import { css } from "./styles.ts";
import { once } from "../../../shared/html.ts";

export { colors, default } from "./index.ts";
export type { BadgeAttributes, BadgeColor, BadgeMeta, BadgeOptions } from "./index.ts";

const styleTag = once(`<style data-comark-badge>${css}</style>`);

const badge: NodeHandler = async (node, state) => {
  const styles = styleTag(state);
  // SAFETY: the parse plugin writes image attributes as strings, or omits them for prose badges.
  const { image, label } = node[1] as { image?: string; label?: string };
  if (image) {
    const attr = (value: string) => escapeHtml(value, { '"': "&quot;" });
    return `${styles}<img class="cb-image" src="${attr(image)}" alt="${attr(label ?? "Badge")}" height="26">`;
  }
  // SAFETY: the parse plugin writes `color` as a string.
  const color = escapeHtml(String((node[1].color as string | undefined) ?? "primary"), {
    '"': "&quot;",
  });
  return `${styles}<span class="cb" data-color="${color}">${await state.flow(node, state)}</span>`;
};

/** The HTML renderer for `:badge`. Pass it as `components`; it inlines the styles once per document. */
export const components: Record<"badge", NodeHandler> = { badge };
