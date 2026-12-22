import { type Component, defineAsyncComponent } from "vue";
import { lazyBlocks } from "./lazy.ts";

/**
 * The components of `comark-ui/vue`, for a document parsed elsewhere, where each block's package loads on first use. A
 * page downloads only the blocks it renders. Vue's server renderer waits for them, so a server render arrives drawn.
 */
export const components = lazyBlocks<Component, Component>(
  "comark-ui/vue/lazy",
  // Read .components at each import so bundlers can leave the parse plugins out.
  {
    carousel: async () => (await import("comark-carousel/vue")).components,
    cast: async () => (await import("comark-cast/vue")).components,
    charts: async () => (await import("comark-charts/vue")).components,
    chips: async () => (await import("comark-chips/vue")).components,
    colors: async () => (await import("comark-colors/vue")).components,
    diagrams: async () => (await import("comark-diagrams/vue")).components,
    mermaid: async () => (await import("./vue-mermaid.ts")).components,
    embed: async () => (await import("comark-embed/vue")).components,
    github: async () => (await import("comark-github/vue")).components,
    icon: async () => (await import("comark-icon/vue")).components,
    mark: async () => (await import("comark-mark/vue")).components,
    math: async () => (await import("comark-mathml/vue")).components,
    details: async () => (await import("comark-details/vue")).components,
    links: async () => (await import("comark-links/vue")).components,
    fileTree: async () => (await import("comark-file-tree/vue")).components,
    fields: async () => (await import("comark-fields/vue")).components,
    properties: async () => (await import("comark-properties/vue")).components,
    social: async () => (await import("comark-social/vue")).components,
    badge: async () => (await import("comark-badge/vue")).components,
    media: async () => (await import("comark-media/vue")).components,
    metrics: async () => (await import("comark-metrics/vue")).components,
    table: async () => (await import("comark-table/vue")).components,
    cards: async () => (await import("comark-cards/vue")).components,
    qr: async () => (await import("comark-qr/vue")).components,
    sources: async () => (await import("comark-sources/vue")).components,
    steps: async () => (await import("comark-steps/vue")).components,
    files: async () => (await import("comark-files/vue")).components,
    tabs: async () => (await import("comark-tabs/vue")).components,
    outline: async () => (await import("comark-outline/vue")).components,
    tests: async () => (await import("comark-tests/vue")).components,
    gitGraph: async () => (await import("comark-git-graph/vue")).components,
    bundle: async () => (await import("comark-bundle/vue")).components,
    time: async () => (await import("comark-time/vue")).components,
    zoom: async () => (await import("comark-zoom/vue")).components,
    motion: async () => (await import("comark-motion/vue")).components,
    magicMove: async () => (await import("comark-magic-move/vue")).components,
    code: async () => (await import("comark-code/vue")).components,
    codeNotes: async () => (await import("comark-code-notes/vue")).components,
    typeset: async () => (await import("./vue-typeset.ts")).components,
  },
  defineAsyncComponent,
);
