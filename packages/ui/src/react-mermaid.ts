import { createPeleComponent } from "comark-pele/react";
import { createElement, useEffect } from "react";
import { addMermaidStyles, mermaidBar, startMermaid } from "./client.ts";

const Pele = createPeleComponent({ onRender: addMermaidStyles, onError: addMermaidStyles });

// Pele's card in `.cmm` with the bar of buttons, as `comark-ui/html` draws it. In the browser Pele's own `mount()` zooms
// the diagram in place, so it doesn't zoom with comark-zoom.
export function Mermaid(props: Parameters<typeof Pele>[0]) {
  useEffect(() => startMermaid(), []);
  return createElement(
    "div",
    { className: "cmm", "data-comark-frame": "", "data-source": props.content },
    createElement(Pele, props),
    createElement("div", {
      className: "cmm-bar",
      dangerouslySetInnerHTML: { __html: mermaidBar() },
    }),
  );
}

export const components = { pele: Mermaid };
