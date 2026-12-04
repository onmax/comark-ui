import type { NodeHandler } from "comark";
import { css } from "./styles.ts";
import { rawText } from "../../../shared/text.ts";
import { attr, once } from "../../../shared/html.ts";

export { default, LANGUAGES, sanitizeSvg } from "./index.ts";
export type { DiagramAttributes, DiagramsMeta, DiagramsOptions } from "./index.ts";

const styleTag = once(`<style data-comark-diagrams>${css}</style>`);

const diagram: NodeHandler = ([, attrs], state) => {
  const { type, svg, label } = attrs;
  if (!svg) return "";
  const styles = styleTag(state);
  // The plugin sanitized the SVG when it drew it.
  return (
    `${styles}<figure class="cdg" data-comark-frame data-type="${attr(type)}"><div class="cdg-svg"${label ? ` role="img" aria-label="${attr(label)}"` : ""}>${rawText(svg)}</div>` +
    `${label ? `<figcaption>${attr(label)}</figcaption>` : ""}</figure>`
  );
};

/** The HTML renderer for diagrams. Pass it as `components`; it inlines the styles once per document. */
export const components: Record<"diagram", NodeHandler> = { diagram };
