import type { NodeHandler } from "comark";
import { css } from "./styles.ts";
import { once } from "../../../shared/html.ts";

export { default, NOTES_TAG } from "./index.ts";
export type { CodeNotesAttributes, CodeNotesMeta } from "./index.ts";

const styleTag = once(`<style data-comark-code-notes>${css}</style>`);

const notes: NodeHandler = async ([, attrs, ...children], state) => {
  const styles = styleTag(state);
  const start = Number(attrs.start);
  return (
    `${styles}<ol class="cn-notes" data-comark-frame${Number.isInteger(start) && start !== 1 ? ` start="${start}"` : ""}>` +
    `${await state.flow(["div", {}, ...children], state)}</ol>`
  );
};

/** The HTML renderer for code notes. Pass it as `components`; it inlines the styles once per document. */
export const components: Record<"code-notes", NodeHandler> = { "code-notes": notes };
