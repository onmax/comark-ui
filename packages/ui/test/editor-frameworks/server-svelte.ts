import { render as renderSvelte } from "svelte/server";
import { ComarkEditor } from "../../src/svelte/editor.js";

export const render = (value: string) => renderSvelte(ComarkEditor, { props: { value } }).body;
