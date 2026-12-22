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
  // Read .components at each import so bundlers can leave the parse plugins out.
  {
    carousel: async () => (await import("comark-carousel/react")).components,
    cast: async () => (await import("comark-cast/react")).components,
    charts: async () => (await import("comark-charts/react")).components,
    chips: async () => (await import("comark-chips/react")).components,
    colors: async () => (await import("comark-colors/react")).components,
    diagrams: async () => (await import("comark-diagrams/react")).components,
    mermaid: async () => (await import("./react-mermaid.ts")).components,
    embed: async () => (await import("comark-embed/react")).components,
    github: async () => (await import("comark-github/react")).components,
    icon: async () => (await import("comark-icon/react")).components,
    mark: async () => (await import("comark-mark/react")).components,
    math: async () => (await import("comark-mathml/react")).components,
    details: async () => (await import("comark-details/react")).components,
    links: async () => (await import("comark-links/react")).components,
    fileTree: async () => (await import("comark-file-tree/react")).components,
    fields: async () => (await import("comark-fields/react")).components,
    properties: async () => (await import("comark-properties/react")).components,
    social: async () => (await import("comark-social/react")).components,
    badge: async () => (await import("comark-badge/react")).components,
    media: async () => (await import("comark-media/react")).components,
    metrics: async () => (await import("comark-metrics/react")).components,
    table: async () => (await import("comark-table/react")).components,
    cards: async () => (await import("comark-cards/react")).components,
    qr: async () => (await import("comark-qr/react")).components,
    sources: async () => (await import("comark-sources/react")).components,
    steps: async () => (await import("comark-steps/react")).components,
    files: async () => (await import("comark-files/react")).components,
    tabs: async () => (await import("comark-tabs/react")).components,
    outline: async () => (await import("comark-outline/react")).components,
    tests: async () => (await import("comark-tests/react")).components,
    gitGraph: async () => (await import("comark-git-graph/react")).components,
    bundle: async () => (await import("comark-bundle/react")).components,
    time: async () => (await import("comark-time/react")).components,
    zoom: async () => (await import("comark-zoom/react")).components,
    motion: async () => (await import("comark-motion/react")).components,
    magicMove: async () => (await import("comark-magic-move/react")).components,
    code: async () => (await import("comark-code/react")).components,
    codeNotes: async () => (await import("comark-code-notes/react")).components,
    typeset: async () => (await import("./react-typeset.ts")).components,
  },
  (load) => {
    const Block = lazy(async () => ({ default: await load() }));
    return (props: Record<string, unknown>) =>
      createElement(Suspense, null, createElement(Block, props));
  },
);
