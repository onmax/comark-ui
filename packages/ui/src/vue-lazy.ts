import { type Component, defineAsyncComponent } from "vue";

type Components = Record<string, Component>;

// Each tag imports its package's Vue entry the first time a document renders it. A test checks that the tags here are
// the tags of `comark-ui/vue`, so a package that adds a component fails it until the component is listed.
const lazy = (load: () => Promise<Components>, tags: string[]): Components =>
  Object.fromEntries(
    tags.map((tag) => [
      tag,
      defineAsyncComponent(async () => {
        const component = (await load())[tag];
        if (!component)
          throw new Error(`comark-ui/vue/lazy lists ${tag}, which its package doesn't export.`);
        return component;
      }),
    ]),
  );

/**
 * The components of `comark-ui/vue`, for a document parsed elsewhere, where each block's package loads on first use. A
 * page downloads only the blocks it renders. Vue's server renderer waits for them, so a server render arrives drawn.
 */
export const components = {
  // Read .components at each import so bundlers can leave the parse plugins out.
  ...lazy(
    async () => (await import("comark-carousel/vue")).components,
    ["Carousel", "Slide", "Gallery"],
  ),
  ...lazy(async () => (await import("comark-cast/vue")).components, ["Cast"]),
  ...lazy(async () => (await import("comark-charts/vue")).components, ["Chart"]),
  ...lazy(async () => (await import("comark-chips/vue")).components, ["Chip"]),
  ...lazy(async () => (await import("comark-colors/vue")).components, ["Color", "Palette"]),
  ...lazy(async () => (await import("comark-diagrams/vue")).components, ["Diagram"]),
  ...lazy(async () => (await import("./vue-mermaid.ts")).components, ["pele"]),
  ...lazy(async () => (await import("comark-embed/vue")).components, ["Embed"]),
  ...lazy(async () => (await import("comark-github/vue")).components, ["GithubCallout"]),
  ...lazy(async () => (await import("comark-icon/vue")).components, ["Icon"]),
  ...lazy(async () => (await import("comark-mark/vue")).components, ["Mark", "Sup"]),
  ...lazy(async () => (await import("comark-mathml/vue")).components, ["Formula"]),
  ...lazy(
    async () => (await import("comark-details/vue")).components,
    ["Accordion", "Disclosure", "DisclosureSummary"],
  ),
  ...lazy(
    async () => (await import("comark-links/vue")).components,
    ["H1", "H2", "H3", "H4", "H5", "H6", "LinksStyles"],
  ),
  ...lazy(
    async () => (await import("comark-file-tree/vue")).components,
    ["FileTree", "FileTreeItem"],
  ),
  ...lazy(async () => (await import("comark-fields/vue")).components, ["Field", "FieldGroup"]),
  ...lazy(async () => (await import("comark-properties/vue")).components, ["Properties"]),
  ...lazy(
    async () => (await import("comark-social/vue")).components,
    ["Post", "Thread", "Conversation"],
  ),
  ...lazy(async () => (await import("comark-badge/vue")).components, ["Badge"]),
  ...lazy(async () => (await import("comark-media/vue")).components, ["Media"]),
  ...lazy(
    async () => (await import("comark-metrics/vue")).components,
    ["Delta", "ProgressBar", "StatTiles"],
  ),
  ...lazy(async () => (await import("comark-table/vue")).components, ["DataTable"]),
  ...lazy(
    async () => (await import("comark-cards/vue")).components,
    ["Card", "CardTitle", "CardGroup", "Columns", "Column"],
  ),
  ...lazy(async () => (await import("comark-qr/vue")).components, ["Qr"]),
  ...lazy(async () => (await import("comark-sources/vue")).components, ["Sources"]),
  ...lazy(async () => (await import("comark-steps/vue")).components, ["Steps", "Step"]),
  ...lazy(async () => (await import("comark-files/vue")).components, ["Files", "FilesIcon"]),
  ...lazy(async () => (await import("comark-tabs/vue")).components, ["Tabs", "TabsItem"]),
  ...lazy(async () => (await import("comark-outline/vue")).components, ["Toc", "TocRail"]),
  ...lazy(async () => (await import("comark-tests/vue")).components, ["Tests"]),
  ...lazy(
    async () => (await import("comark-git-graph/vue")).components,
    ["GitGraph", "GitGraphLines"],
  ),
  ...lazy(async () => (await import("comark-bundle/vue")).components, ["Bundle"]),
  ...lazy(async () => (await import("comark-time/vue")).components, ["RelativeTime"]),
  ...lazy(async () => (await import("comark-zoom/vue")).components, ["Zoom", "ZoomRuntime"]),
  ...lazy(async () => (await import("comark-motion/vue")).components, ["MotionRuntime"]),
  ...lazy(
    async () => (await import("comark-magic-move/vue")).components,
    ["MagicMove", "MagicMoveStep"],
  ),
  ...lazy(async () => (await import("comark-code/vue")).components, ["Pre"]),
  ...lazy(async () => (await import("comark-code-notes/vue")).components, ["CodeNotes"]),
  // Every document has the typeset styles, but they are about 12 kB, so they load with the first document like a block.
  // A server render already holds them.
  ...lazy(async () => (await import("./vue-typeset.ts")).components, ["typeset-styles"]),
} satisfies Components;
