// The Svelte files ship as source for the app to compile, so they reach comark-pele through this bundled entry: comark-ui
// bundles comark-pele and Pele instead of installing them. This is the entry for a server, which draws diagrams as it
// renders them; `comark-ui/pele` resolves to `pele-browser.ts` for the `browser` condition.
import * as render from "comark-pele/render";

export { default } from "comark-pele";
export const helpers: typeof render | undefined = render;
export const load = async () => render;
