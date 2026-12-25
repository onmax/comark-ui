// The components of `comark-ui/svelte`, for a document parsed elsewhere, where each block's package loads on first use.
import { pascalCase } from "comark/utils";
import { lazyBlocks } from "comark-ui/framework";
import Lazy, { bind } from "./Lazy.svelte";

const blocks = new Map();

export const components = lazyBlocks(
  "comark-ui/svelte/lazy",
  // Each package's renderers entry has no parse plugin, which a bundler would keep with any export of a dynamic import.
  {
    carousel: async () => (await import("comark-carousel/svelte/renderers")).components,
    cast: async () => (await import("comark-cast/svelte/renderers")).components,
    charts: async () => (await import("comark-charts/svelte/renderers")).components,
    chips: async () => (await import("comark-chips/svelte/renderers")).components,
    colors: async () => (await import("comark-colors/svelte/renderers")).components,
    diagrams: async () => (await import("comark-diagrams/svelte/renderers")).components,
    mermaid: async () => ({ pele: (await import("./Mermaid.svelte")).default }),
    embed: async () => (await import("comark-embed/svelte/renderers")).components,
    github: async () => (await import("comark-github/svelte/renderers")).components,
    icon: async () => (await import("comark-icon/svelte/renderers")).components,
    mark: async () => (await import("comark-mark/svelte/renderers")).components,
    math: async () => (await import("comark-mathml/svelte/renderers")).components,
    details: async () => (await import("comark-details/svelte/renderers")).components,
    links: async () => (await import("comark-links/svelte/renderers")).components,
    fileTree: async () => (await import("comark-file-tree/svelte/renderers")).components,
    fields: async () => (await import("comark-fields/svelte/renderers")).components,
    properties: async () => (await import("comark-properties/svelte/renderers")).components,
    social: async () => (await import("comark-social/svelte/renderers")).components,
    badge: async () => (await import("comark-badge/svelte/renderers")).components,
    media: async () => (await import("comark-media/svelte/renderers")).components,
    metrics: async () => (await import("comark-metrics/svelte/renderers")).components,
    table: async () => (await import("comark-table/svelte/renderers")).components,
    cards: async () => (await import("comark-cards/svelte/renderers")).components,
    qr: async () => (await import("comark-qr/svelte/renderers")).components,
    sources: async () => (await import("comark-sources/svelte/renderers")).components,
    steps: async () => (await import("comark-steps/svelte/renderers")).components,
    files: async () => (await import("comark-files/svelte/renderers")).components,
    tabs: async () => (await import("comark-tabs/svelte/renderers")).components,
    outline: async () => (await import("comark-outline/svelte/renderers")).components,
    tests: async () => (await import("comark-tests/svelte/renderers")).components,
    gitGraph: async () => (await import("comark-git-graph/svelte/renderers")).components,
    bundle: async () => (await import("comark-bundle/svelte/renderers")).components,
    time: async () => (await import("comark-time/svelte/renderers")).components,
    zoom: async () => (await import("comark-zoom/svelte/renderers")).components,
    motion: async () => (await import("comark-motion/svelte/renderers")).components,
    magicMove: async () => (await import("comark-magic-move/svelte/renderers")).components,
    code: async () => (await import("comark-code/svelte/renderers")).components,
    codeNotes: async () => (await import("comark-code-notes/svelte/renderers")).components,
    typeset: async () => ({ "typeset-styles": (await import("./Typeset.svelte")).default }),
  },
  (load) => {
    const block = {
      component: undefined,
      load: async () => (block.component ??= await load()),
    };
    const component = (...args) => {
      bind(block);
      return Lazy(...args);
    };
    blocks.set(component, block);
    return component;
  },
);

// As `@comark/svelte` finds a tag's component, without the Prose names this map doesn't have.
const used = (nodes, found = new Set()) => {
  for (const node of nodes) {
    if (!Array.isArray(node)) continue;
    const block = blocks.get(components[pascalCase(node[0])] || components[node[0]]);
    if (block) found.add(block);
    used(node.slice(2), found);
  }
  return found;
};

export const preload = async (value) => {
  await Promise.all([...used(value.nodes)].map((block) => block.load()));
};
