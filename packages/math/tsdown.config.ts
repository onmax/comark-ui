import { readFileSync } from "node:fs";
import { defineComponentsPackage } from "../../tsdown.shared.ts";
import { css } from "./src/styles.ts";

// Temml is bundled rather than installed; it stays a lazy chunk, loaded when a document has math.
export default defineComponentsPackage(css, [], {
  minify: true,
  plugins: [
    {
      name: "temml-notices",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "TEMML-NOTICES.txt",
          source: readFileSync(new URL("./src/TEMML-NOTICES.txt", import.meta.url), "utf8"),
        });
      },
    },
  ],
});
