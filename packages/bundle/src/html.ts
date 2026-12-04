import type { NodeHandler } from "comark";
import { css } from "./styles.ts";
import { attr, once } from "../../../shared/html.ts";
import { rawText } from "../../../shared/text.ts";

export { default } from "./index.ts";
export type {
  BundleAttributes,
  BundleLister,
  BundleMeta,
  BundleOptions,
  BundleReader,
} from "./index.ts";

const styleTag = once(`<style data-comark-bundle>${css}</style>`);

const bundle: NodeHandler = async (node, state) => {
  const styles = styleTag(state);
  const label = rawText(node[1].label);
  return `${styles}<figure class="cbr" data-comark-frame data-not-typeset${label ? ` aria-label="${attr(label)}"` : ""}>${await state.flow(node, state)}</figure>`;
};

/** The HTML renderer for `::bundle`. Pass it as `components`; it inlines the styles once per document. */
export const components: Record<"bundle", NodeHandler> = { bundle };
