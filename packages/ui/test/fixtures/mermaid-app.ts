import { createElement } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { hydrate, mount } from "svelte";
import react from "../../src/react-browser.ts";
import Diagram from "./Mermaid.svelte";

const Mermaid = react().components.pele!;
const recovered: string[] = [];
let shown: ReturnType<typeof mount>;
// Pele calls this once it has drawn into the page, which is when it owns the element.
const options = { onRender: () => app.rendered++ };

// The browser build of the diagrams, started by a test once it has the page it wants: `hydrating` for one a server drew.
const app = {
  recovered,
  rendered: 0,
  react(target: HTMLElement, content: string, hydrating: boolean) {
    const element = createElement(Mermaid, { content, options });
    if (hydrating)
      hydrateRoot(target, element, {
        onRecoverableError: (error) => recovered.push(String(error)),
      });
    else createRoot(target).render(element);
  },
  svelte(target: HTMLElement, content: string, hydrating: boolean) {
    shown = (hydrating ? hydrate : mount)(Diagram, {
      target,
      props: { initial: content, options },
    });
  },
  updateSvelte(content: string) {
    shown.update(content);
  },
};
Object.assign(window, { app });
