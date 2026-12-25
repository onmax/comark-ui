import { createElement, lazy } from "react";
import { createMermaid, type PeleProps, peleDefaults } from "./react-mermaid-card.ts";

// Pele is about 270 kB gzipped, so it loads only when a document has a diagram. A diagram whose load failed keeps its
// source; the next one to mount gets a new lazy component, so it asks again.
const load = () =>
  lazy(() =>
    import("comark-pele/react").then(({ createPeleComponent }) => ({
      default: createPeleComponent(peleDefaults),
    })),
  );
let Pele = load();

export const Mermaid = createMermaid(
  (props: PeleProps) => createElement(Pele, props),
  () => (Pele = load()),
);

export const components = { pele: Mermaid };
