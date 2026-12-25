import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { render } from "svelte/server";
import react from "comark-ui/react";
import Diagram from "./Mermaid.svelte";

/** What a server sends for one diagram, drawn. */
export const serverRender = (renderer: string, content: string): string =>
  renderer === "react"
    ? renderToString(createElement(react().components.pele!, { content }))
    : render(Diagram, { props: { initial: content } }).body;
