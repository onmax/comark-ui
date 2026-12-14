import type { NodeHandler } from "comark";
import { iconStyle } from "./client.ts";
import { ICON_TAG } from "./index.ts";
import { css } from "./styles.ts";
import { rawText } from "../../../shared/text.ts";
import { attr, once } from "../../../shared/html.ts";

export {
  createIcons,
  default,
  describeIconProblem,
  ICON_TAG,
  iconProblemRule,
  parseIconName,
} from "./index.ts";
export type {
  IconCollection,
  IconData,
  IconMeta,
  IconOptions,
  IconProblem,
  IconRule,
  Icons,
} from "./index.ts";
export { css };

/**
 * An icon as HTML: decorative, or announced as an image when it has a `label`. The styles come separately: from the
 * `icon` renderer once per document, or `css` in the page.
 */
export function iconHtml(
  icon: { image?: string; ratio?: string | number; mask?: unknown },
  label?: string,
): string {
  // A tree an older version parsed, or one a host filtered, can hold an icon without its image.
  if (!icon.image) return "";
  const style = Object.entries(iconStyle(icon.image, icon.ratio))
    .map(([property, value]) => `${property}:${value}`)
    .join(";");
  return `<span class="ci"${icon.mask ? " data-mask" : ""} ${label ? `role="img" aria-label="${attr(label)}"` : 'aria-hidden="true"'} style="${attr(style)}"></span>`;
}

/** The icon styles as one inline `<style>`, once per render. Other plugins' HTML renderers call it to draw icons. */
export const iconStyles = once(`<style data-comark-icon>${css}</style>`);

const icon: NodeHandler = ([, attrs], state) => {
  const image = rawText(attrs.image);
  if (!image) return "";
  return `${iconStyles(state)}${iconHtml({ image, ratio: rawText(attrs.ratio), mask: attrs.mask }, rawText(attrs.label))}`;
};

/** The HTML renderer for `:icon`. Pass it as `components`; it inlines the styles once per document. */
export const components: Record<typeof ICON_TAG, NodeHandler> = { [ICON_TAG]: icon };
