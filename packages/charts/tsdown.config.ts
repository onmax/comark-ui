import { defineComponentsPackage } from "../../tsdown.shared.ts";
import { css } from "./src/styles.ts";

// flint-chart is bundled rather than installed: its package is ~40 MB of renderers we don't use, so its license ships beside the bundle.
export default defineComponentsPackage(
  css,
  ["src/info.ts"],
  [{ from: "node_modules/flint-chart/LICENSE", to: "dist", rename: "flint-chart.LICENSE" }],
);
