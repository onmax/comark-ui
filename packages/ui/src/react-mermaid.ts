import { createPeleComponent } from "comark-pele/react";
import { createMermaid, peleDefaults } from "./react-mermaid-card.ts";

export const Mermaid = createMermaid(createPeleComponent(peleDefaults));

export const components = { pele: Mermaid };
