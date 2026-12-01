import { defineComponentsPackage } from "../../tsdown.shared.ts";
import { css } from "./src/styles.ts";

// Vega, vega-lite, flint-chart and d3-sankey are bundled rather than installed, since an app uses a small part of them.
// The neutral platform with `module` first picks their ESM browser builds, which carry no `fs`, `canvas`, or UMD.
export default defineComponentsPackage(css, ["src/info.ts"], {
  platform: "neutral",
  inputOptions: { resolve: { mainFields: ["module", "main"] } },
  minify: true,
  // Neutral would write `.js`; the exports name `.mjs`.
  fixedExtension: true,
});
