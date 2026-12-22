import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { mount as mountSvelte } from "svelte";
import { ComarkHtml as ReactHtml } from "../../src/html-react.ts";
import SvelteHtml from "./ComarkHtml.svelte";

/** Mounts a framework's `ComarkHtml` into `target` in a client-only app, and returns a function that replaces its HTML and tag. */
export function mount(renderer: string, target: HTMLElement, html: string, tag?: string) {
  if (renderer === "react") {
    const root = createRoot(target);
    const update = (html: string, tag?: string) =>
      root.render(createElement(ReactHtml, { html, tag }));
    update(html, tag);
    return update;
  }
  return mountSvelte(SvelteHtml, { target, props: { initial: html, initialTag: tag } }).update;
}
