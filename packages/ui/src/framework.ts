// The Svelte files ship as source for the app to compile, so they reach the code they share with the Vue and React
// entries through this bundled entry. It stays clear of `client.ts`, whose styles a lazy page loads with the block.
export { runScripts } from "./html-scripts.ts";
export { lazyBlocks } from "./lazy.ts";
export { hasSharedTypeset, shareTypeset } from "./typeset-sheet.ts";
