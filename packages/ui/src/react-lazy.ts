import { type ComponentType, createElement, lazy, Suspense } from "react";
import { lazyBlocks } from "./lazy.ts";

// oxlint-disable-next-line no-explicit-any -- the type `@comark/react` takes for its components.
type AnyComponent = ComponentType<any>;

/**
 * The components of `comark-ui/react`, for a document parsed elsewhere, where each block's package loads on first use.
 * A page downloads only the blocks it renders. Each block is its own Suspense boundary that shows nothing while it
 * loads, so a server renderer that waits for Suspense, such as `renderToPipeableStream` or `prerender`, sends it drawn.
 */
export const components = lazyBlocks<AnyComponent, AnyComponent>(
  "comark-ui/react/lazy",
  // Each package's renderers entry has no parse plugin, which a bundler would keep with any export of a dynamic import.
  {
    carousel: async () => (await import("comark-carousel/react/renderers")).components,
    cast: async () => (await import("comark-cast/react/renderers")).components,
    charts: async () => (await import("comark-charts/react/renderers")).components,
    chips: async () => (await import("comark-chips/react/renderers")).components,
    colors: async () => (await import("comark-colors/react/renderers")).components,
    diagrams: async () => (await import("comark-diagrams/react/renderers")).components,
    mermaid: async () => (await import("./react-mermaid.ts")).components,
    embed: async () => (await import("comark-embed/react/renderers")).components,
    github: async () => (await import("comark-github/react/renderers")).components,
    icon: async () => (await import("comark-icon/react/renderers")).components,
    mark: async () => (await import("comark-mark/react/renderers")).components,
    math: async () => (await import("comark-mathml/react/renderers")).components,
    details: async () => (await import("comark-details/react/renderers")).components,
    links: async () => (await import("comark-links/react/renderers")).components,
    fileTree: async () => (await import("comark-file-tree/react/renderers")).components,
    fields: async () => (await import("comark-fields/react/renderers")).components,
    properties: async () => (await import("comark-properties/react/renderers")).components,
    social: async () => (await import("comark-social/react/renderers")).components,
    badge: async () => (await import("comark-badge/react/renderers")).components,
    media: async () => (await import("comark-media/react/renderers")).components,
    metrics: async () => (await import("comark-metrics/react/renderers")).components,
    table: async () => (await import("comark-table/react/renderers")).components,
    cards: async () => (await import("comark-cards/react/renderers")).components,
    qr: async () => (await import("comark-qr/react/renderers")).components,
    sources: async () => (await import("comark-sources/react/renderers")).components,
    steps: async () => (await import("comark-steps/react/renderers")).components,
    files: async () => (await import("comark-files/react/renderers")).components,
    tabs: async () => (await import("comark-tabs/react/renderers")).components,
    outline: async () => (await import("comark-outline/react/renderers")).components,
    tests: async () => (await import("comark-tests/react/renderers")).components,
    gitGraph: async () => (await import("comark-git-graph/react/renderers")).components,
    bundle: async () => (await import("comark-bundle/react/renderers")).components,
    time: async () => (await import("comark-time/react/renderers")).components,
    zoom: async () => (await import("comark-zoom/react/renderers")).components,
    motion: async () => (await import("comark-motion/react/renderers")).components,
    magicMove: async () => (await import("comark-magic-move/react/renderers")).components,
    code: async () => (await import("comark-code/react/renderers")).components,
    codeNotes: async () => (await import("comark-code-notes/react/renderers")).components,
    typeset: async () => (await import("./react-typeset.ts")).components,
  },
  (load) => {
    const Block = lazy(async () => ({ default: await load() }));
    return (props: Record<string, unknown>) =>
      createElement(Suspense, null, createElement(Block, props));
  },
);
