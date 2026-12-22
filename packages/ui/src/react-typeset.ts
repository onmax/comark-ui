import { createElement } from "react";
import { typesetCss } from "./typeset-css.ts";

// Rendered with the document rather than added on mount, so `@scope` styles its root and server renders arrive styled.
export const typeset = () =>
  createElement("style", {
    "data-comark-typeset": "",
    dangerouslySetInnerHTML: { __html: typesetCss },
  });

export const components = { "typeset-styles": typeset };
