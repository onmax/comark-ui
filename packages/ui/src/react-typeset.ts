import {
  createElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { typesetCss } from "./typeset-css.ts";
import { hasSharedTypeset, shareTypeset } from "./typeset-sheet.ts";

// One object for every render: React rewrites the style's contents whenever this one changes identity.
const full = { __html: typesetCss };
const empty = { __html: "" };

// A style that renders empty needs the shared sheet before the first paint. React 18 warns about layout effects on a
// server, which runs neither.
const useMounted = typeof document === "undefined" ? useEffect : useLayoutEffect;
const subscribe = () => () => {};

// Rendered with the document rather than added on mount, so `@scope` styles its root and server renders arrive styled.
// Once mounted, the styles move to the one sheet the page shares, and later documents render without them.
export const typeset = () => {
  const style = useRef<HTMLStyleElement>(null);
  // React reads the server's value while it hydrates, whatever the page has by then, and the first one stays.
  const shared = useSyncExternalStore(subscribe, hasSharedTypeset, () => false);
  const [html] = useState(shared ? empty : full);
  useMounted(() => shareTypeset(style.current!), []);
  return createElement("style", {
    ref: style,
    "data-comark-typeset": "",
    dangerouslySetInnerHTML: html,
  });
};

export const components = { "typeset-styles": typeset };
