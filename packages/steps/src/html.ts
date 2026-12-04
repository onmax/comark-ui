import type { NodeHandler } from "comark";
import { escapeHtml } from "comark/utils";
import { counterReset } from "./client.ts";
import { css } from "./styles.ts";
import { once } from "../../../shared/html.ts";

export { default } from "./index.ts";
export type { StepAttributes, StepsAttributes, StepsMeta } from "./index.ts";

const styleTag = once(`<style data-comark-steps>${css}</style>`);

const steps: NodeHandler = async (node, state) => {
  const styles = styleTag(state);
  const reset = counterReset(node[1].start);
  const start = reset
    ? ` start="${escapeHtml(String(node[1].start))}" style="counter-reset:${reset}"`
    : "";
  return `${styles}<ol class="cs"${start}>${await state.flow(node, state)}</ol>`;
};

const step: NodeHandler = async (node, state) =>
  `<li class="cs-step">${await state.flow(node, state)}</li>`;

/** The HTML renderer for `::steps`. Pass it as `components`; it inlines the styles once per document. */
export const components: Record<"steps" | "step", NodeHandler> = { steps, step };
