import { defineComponentsPackage } from "../../tsdown.shared.ts";
import { css } from "./src/styles.ts";

// Temml is bundled rather than installed; it stays a lazy chunk, loaded when a document has math.
export default defineComponentsPackage(css, [], { minify: true });
