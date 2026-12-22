// The tags of each package's renderer entry, the same in Vue, React, and Svelte. A test checks each lazy map against
// its preset's components, so a package that adds a component fails it until the component is listed here.
const tags = {
  carousel: ["Carousel", "Slide", "Gallery"],
  cast: ["Cast"],
  charts: ["Chart"],
  chips: ["Chip"],
  colors: ["Color", "Palette"],
  diagrams: ["Diagram"],
  mermaid: ["pele"],
  embed: ["Embed"],
  github: ["GithubCallout"],
  icon: ["Icon"],
  mark: ["Mark", "Sup"],
  math: ["Formula"],
  details: ["Accordion", "Disclosure", "DisclosureSummary"],
  links: ["H1", "H2", "H3", "H4", "H5", "H6", "LinksStyles"],
  fileTree: ["FileTree", "FileTreeItem"],
  fields: ["Field", "FieldGroup"],
  properties: ["Properties"],
  social: ["Post", "Thread", "Conversation"],
  badge: ["Badge"],
  media: ["Media"],
  metrics: ["Delta", "ProgressBar", "StatTiles"],
  table: ["DataTable"],
  cards: ["Card", "CardTitle", "CardGroup", "Columns", "Column"],
  qr: ["Qr"],
  sources: ["Sources"],
  steps: ["Steps", "Step"],
  files: ["Files", "FilesIcon"],
  tabs: ["Tabs", "TabsItem"],
  outline: ["Toc", "TocRail"],
  tests: ["Tests"],
  gitGraph: ["GitGraph", "GitGraphLines"],
  bundle: ["Bundle"],
  time: ["RelativeTime"],
  zoom: ["Zoom", "ZoomRuntime"],
  motion: ["MotionRuntime"],
  magicMove: ["MagicMove", "MagicMoveStep"],
  code: ["Pre"],
  codeNotes: ["CodeNotes"],
  // Every document has the typeset styles, but they are about 12 kB, so they load with the first document like a block.
  // A server render already holds them.
  typeset: ["typeset-styles"],
} as const;

/** One import per package, each giving that package's components for one framework. */
type LazyLoaders<C> = Record<keyof typeof tags, () => Promise<Record<string, C>>>;

/**
 * A component per tag, made by `wrap` from a loader that imports the tag's package the first time it is called.
 * `entry` names the lazy entry in the error for a tag its package doesn't export.
 */
export const lazyBlocks = <C, W>(
  entry: string,
  loaders: LazyLoaders<C>,
  wrap: (load: () => Promise<C>) => W,
): Record<string, W> =>
  Object.fromEntries(
    // SAFETY: the keys of `tags`, which Object.keys types as strings.
    (Object.keys(tags) as (keyof typeof tags)[]).flatMap((name) =>
      tags[name].map((tag) => [
        tag,
        wrap(async () => {
          const component = (await loaders[name]())[tag];
          if (!component)
            throw new Error(`${entry} lists ${tag}, which its package doesn't export.`);
          return component;
        }),
      ]),
    ),
  );
