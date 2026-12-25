import pele from "comark-pele/react";
import { Mermaid } from "./react-mermaid.ts";
import { reactPreset } from "./react-preset.ts";

export { commentsCss, criticCss } from "./index.ts";
export type { PresetOptions } from "./index.ts";

// A server renderer draws the diagram in `renderToString`, so this entry holds Pele. Bundlers building for the browser
// resolve `comark-ui/react` to `react-browser.ts` instead.
export default reactPreset({ default: pele, components: { pele: Mermaid } });
