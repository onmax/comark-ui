import { type Component, defineAsyncComponent } from "vue";
import { lazyBlocks } from "./lazy.ts";

/**
 * The components of `comark-ui/vue`, for a document parsed elsewhere, where each block's package loads on first use. A
 * page downloads only the blocks it renders. Vue's server renderer waits for them, so a server render arrives drawn.
 */
export const components = lazyBlocks<Component, Component>(
  "comark-ui/vue/lazy",
  // Each package's renderers entry has no parse plugin, which a bundler would keep with any export of a dynamic import.
  {
    carousel: async () => (await import("comark-carousel/vue/renderers")).components,
    cast: async () => (await import("comark-cast/vue/renderers")).components,
    charts: async () => (await import("comark-charts/vue/renderers")).components,
    chips: async () => (await import("comark-chips/vue/renderers")).components,
    colors: async () => (await import("comark-colors/vue/renderers")).components,
    diagrams: async () => (await import("comark-diagrams/vue/renderers")).components,
    mermaid: async () => (await import("./vue-mermaid.ts")).components,
    embed: async () => (await import("comark-embed/vue/renderers")).components,
    github: async () => (await import("comark-github/vue/renderers")).components,
    icon: async () => (await import("comark-icon/vue/renderers")).components,
    mark: async () => (await import("comark-mark/vue/renderers")).components,
    math: async () => (await import("comark-mathml/vue/renderers")).components,
    details: async () => (await import("comark-details/vue/renderers")).components,
    links: async () => (await import("comark-links/vue/renderers")).components,
    fileTree: async () => (await import("comark-file-tree/vue/renderers")).components,
    fields: async () => (await import("comark-fields/vue/renderers")).components,
    properties: async () => (await import("comark-properties/vue/renderers")).components,
    social: async () => (await import("comark-social/vue/renderers")).components,
    badge: async () => (await import("comark-badge/vue/renderers")).components,
    media: async () => (await import("comark-media/vue/renderers")).components,
    metrics: async () => (await import("comark-metrics/vue/renderers")).components,
    table: async () => (await import("comark-table/vue/renderers")).components,
    cards: async () => (await import("comark-cards/vue/renderers")).components,
    qr: async () => (await import("comark-qr/vue/renderers")).components,
    sources: async () => (await import("comark-sources/vue/renderers")).components,
    steps: async () => (await import("comark-steps/vue/renderers")).components,
    files: async () => (await import("comark-files/vue/renderers")).components,
    tabs: async () => (await import("comark-tabs/vue/renderers")).components,
    outline: async () => (await import("comark-outline/vue/renderers")).components,
    tests: async () => (await import("comark-tests/vue/renderers")).components,
    gitGraph: async () => (await import("comark-git-graph/vue/renderers")).components,
    bundle: async () => (await import("comark-bundle/vue/renderers")).components,
    time: async () => (await import("comark-time/vue/renderers")).components,
    zoom: async () => (await import("comark-zoom/vue/renderers")).components,
    motion: async () => (await import("comark-motion/vue/renderers")).components,
    magicMove: async () => (await import("comark-magic-move/vue/renderers")).components,
    code: async () => (await import("comark-code/vue/renderers")).components,
    codeNotes: async () => (await import("comark-code-notes/vue/renderers")).components,
    typeset: async () => (await import("./vue-typeset.ts")).components,
  },
  defineAsyncComponent,
);
