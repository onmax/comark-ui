import pele from "comark-pele";
import { Mermaid } from "./react-mermaid-lazy.ts";
import { reactPreset } from "./react-preset.ts";

export { commentsCss, criticCss } from "./index.ts";
export type { PresetOptions } from "./index.ts";

// `comark-ui/react` for the `browser` condition: the same components, with Pele loaded when a document has a diagram.
export default reactPreset({ default: pele, components: { pele: Mermaid } });
