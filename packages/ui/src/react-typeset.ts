import { createElement, useEffect, useLayoutEffect, useRef } from "react";
import { typesetCss } from "./typeset-css.ts";
import { shareTypeset } from "./typeset-sheet.ts";

const useBeforePaint = typeof document === "undefined" ? useEffect : useLayoutEffect;

// Rendered with the document rather than added on mount, so `@scope` styles its root and server renders arrive styled.
// Once mounted, the styles move to the one sheet the page shares.
export const typeset = () => {
  const style = useRef<HTMLStyleElement>(null);
  useBeforePaint(() => shareTypeset(style.current!), []);
  return createElement("style", {
    ref: style,
    "data-comark-typeset": "",
    dangerouslySetInnerHTML: { __html: typesetCss },
  });
};

export const components = { "typeset-styles": typeset };
