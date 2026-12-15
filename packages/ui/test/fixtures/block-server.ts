import { MarkdownDocument } from "@comark/svelte";
import type { MarkdownDocument as Document } from "comark";
import { render as ssr } from "svelte/server";
import FieldNote from "./FieldNote.svelte";

export const render = (value: Document) =>
  ssr(MarkdownDocument, { props: { value, components: { "field-note": FieldNote } } }).body;
