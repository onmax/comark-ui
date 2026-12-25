// An app that draws documents with the lazy blocks and, on another route, parses them in the browser.
// Its entry uses the lazy module, as an app's does, so the bundler's helpers sit there and not in the parser chunk.
import * as lazy from "../../src/svelte/lazy.js";

export const app = lazy;
export const parse = () => import("../../src/svelte-plugins.ts");
