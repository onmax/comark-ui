// The components of `comark-ui/svelte`, for a document parsed elsewhere, where each block's package loads on first use.
import { pascalCase } from "comark/utils";
import { lazyBlocks } from "comark-ui/framework";
import Lazy, { bind } from "./Lazy.svelte";

const blocks = new Map();

export const components = lazyBlocks(
  "comark-ui/svelte/lazy",
  // Read .components at each import so bundlers can leave the parse plugins out.
  {
    carousel: async () => (await import("comark-carousel/svelte")).components,
    cast: async () => (await import("comark-cast/svelte")).components,
    charts: async () => (await import("comark-charts/svelte")).components,
    chips: async () => (await import("comark-chips/svelte")).components,
    colors: async () => (await import("comark-colors/svelte")).components,
    diagrams: async () => (await import("comark-diagrams/svelte")).components,
    mermaid: async () => ({ pele: (await import("./Mermaid.svelte")).default }),
    embed: async () => (await import("comark-embed/svelte")).components,
    github: async () => (await import("comark-github/svelte")).components,
    icon: async () => (await import("comark-icon/svelte")).components,
    mark: async () => (await import("comark-mark/svelte")).components,
    math: async () => (await import("comark-mathml/svelte")).components,
    details: async () => (await import("comark-details/svelte")).components,
    links: async () => (await import("comark-links/svelte")).components,
    fileTree: async () => (await import("comark-file-tree/svelte")).components,
    fields: async () => (await import("comark-fields/svelte")).components,
    properties: async () => (await import("comark-properties/svelte")).components,
    social: async () => (await import("comark-social/svelte")).components,
    badge: async () => (await import("comark-badge/svelte")).components,
    media: async () => (await import("comark-media/svelte")).components,
    metrics: async () => (await import("comark-metrics/svelte")).components,
    table: async () => (await import("comark-table/svelte")).components,
    cards: async () => (await import("comark-cards/svelte")).components,
    qr: async () => (await import("comark-qr/svelte")).components,
    sources: async () => (await import("comark-sources/svelte")).components,
    steps: async () => (await import("comark-steps/svelte")).components,
    files: async () => (await import("comark-files/svelte")).components,
    tabs: async () => (await import("comark-tabs/svelte")).components,
    outline: async () => (await import("comark-outline/svelte")).components,
    tests: async () => (await import("comark-tests/svelte")).components,
    gitGraph: async () => (await import("comark-git-graph/svelte")).components,
    bundle: async () => (await import("comark-bundle/svelte")).components,
    time: async () => (await import("comark-time/svelte")).components,
    zoom: async () => (await import("comark-zoom/svelte")).components,
    motion: async () => (await import("comark-motion/svelte")).components,
    magicMove: async () => (await import("comark-magic-move/svelte")).components,
    code: async () => (await import("comark-code/svelte")).components,
    codeNotes: async () => (await import("comark-code-notes/svelte")).components,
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
