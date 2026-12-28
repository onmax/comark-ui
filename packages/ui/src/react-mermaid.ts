import { Pele } from "comark-pele/react";
import { createMermaid } from "./react-mermaid-card.ts";

export const Mermaid = createMermaid(Pele);

export const components = { pele: Mermaid };
