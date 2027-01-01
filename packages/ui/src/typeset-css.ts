import { typesetCss } from "./typeset-rules.ts";

export {
  FOLD_WIDTHS,
  GRID_COLUMNS,
  STACK_COLUMNS,
  STACK_ROWS,
  TABLE_WIDTHS,
  WEIGHTS,
} from "./typeset-constants.ts";
export { typesetCss };

/**
 * The same styles for a page's own stylesheet, scoped to every element that matches `selector`, for Comark content
 * that isn't a rendered document, such as a rich-text editor. `comark-ui/typeset.css` is this with `.comark-typeset`.
 * The rules are the same string as `typesetCss`, so the two can't drift.
 */
export const typesetStylesheet = (selector = ".comark-typeset") =>
  typesetCss.replace("@scope{", `@scope (${selector}){`);
