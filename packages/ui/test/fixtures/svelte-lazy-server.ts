import { MarkdownDocument } from "@comark/svelte";
import type { MarkdownDocument as Document } from "comark";
import { render as ssr } from "svelte/server";
import eager from "../../src/svelte/index.js";
import { components, preload } from "../../src/svelte/lazy.js";
import offline from "./offline.ts";

export { preload };
export const tags = {
  lazy: Object.keys(components),
  eager: Object.keys(eager(offline).components),
};
export const render = (value: Document, lazy: boolean) =>
  ssr(MarkdownDocument, {
    props: { value, components: lazy ? components : eager(offline).components },
  }).body;
