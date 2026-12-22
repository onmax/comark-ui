import type { Component } from "svelte";
import type { HTMLAttributes } from "svelte/elements";

/**
 * HTML that `comark-ui/html` rendered, such as a document rendered at build time, with its inline scripts running. An
 * `{@html}` leaves them inert after the first load, so blocks like zoom, carousels, and embeds would never start. It
 * runs them again after it mounts and whenever `html` changes. `tag` is the element it renders, `div` by default; use
 * `span` inside a paragraph. Other props go to that element.
 */
export declare const ComarkHtml: Component<
  { html: string; tag?: string } & HTMLAttributes<HTMLElement>
>;
