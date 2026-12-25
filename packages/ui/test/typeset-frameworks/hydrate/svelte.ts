import { parseMarkdown } from "comark";
import { hydrate as h } from "svelte";
import { render as r } from "svelte/server";
import { typeset } from "../../../src/typeset.ts";
import Host from "./Host.svelte";
const make = () =>
  Promise.all([0, 1, 2].map((i) => parseMarkdown(`# T${i}\n\nbody`, { plugins: [typeset()] })));
export const render = async () => r(Host, { props: { values: await make() } }).body;
export const hydrate = async (host: HTMLElement) => {
  h(Host, { target: host, props: { values: await make() } });
};
