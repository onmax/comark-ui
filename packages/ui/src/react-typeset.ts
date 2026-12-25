import { createElement, useEffect, useRef } from "react";
import { typesetCss } from "./typeset-css.ts";
import { shareTypeset } from "./typeset-sheet.ts";

// One object for every render: React rewrites the style's contents whenever this one changes identity.
const html = { __html: typesetCss };

// Rendered with the document rather than added on mount, so `@scope` styles its root and server renders arrive styled.
// Once mounted, the styles move to the one sheet the page shares.
export const typeset = () => {
  const style = useRef<HTMLStyleElement>(null);
  useEffect(() => shareTypeset(style.current!), []);
  return createElement("style", {
    ref: style,
    "data-comark-typeset": "",
    dangerouslySetInnerHTML: html,
  });
};

export const components = { "typeset-styles": typeset };
