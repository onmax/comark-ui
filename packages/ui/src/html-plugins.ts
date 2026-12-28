import annotate from "comark-annotate";
import calendar from "comark-calendar";
import comments from "comark-comments";
import diff from "comark-diff";
import quiz from "comark-quiz";
import type { AnyPlugin, PresetOptions, Renderer } from "./index.ts";
import { blocksOf, register } from "./plugins.ts";
import { part, parts } from "./renderer-plugins.ts";

export type { PresetOptions } from "./index.ts";

// The names of each package's HTML components. A test checks them against the preset's, so a package that adds a
// component fails it until the component is listed here.
const tags: Record<Exclude<keyof Renderer<undefined>, "typeset">, string[]> = {
  annotate: ["screenshot", "compare", "annotation"],
  badge: ["badge"],
  bundle: ["bundle"],
  calendar: ["calendar", "event"],
  cards: ["card", "card-title", "card-group", "columns", "column"],
  carousel: ["carousel", "slide", "gallery"],
  cast: ["cast"],
  charts: ["chart"],
  chips: ["chip"],
  code: ["pre"],
  codeNotes: ["code-notes"],
  colors: ["color", "palette"],
  comments: ["suggestion", "comment", "comments", "comments-render"],
  details: ["accordion", "disclosure", "disclosure-summary"],
  diagrams: ["diagram"],
  diff: ["diff", "pull", "scope"],
  embed: ["embed"],
  fields: ["field", "field-group"],
  fileTree: ["file-tree", "file-tree-item"],
  files: ["files", "files-icon"],
  gitGraph: ["git-graph", "git-graph-lines"],
  github: ["github-callout"],
  icon: ["icon"],
  links: ["h1", "h2", "h3", "h4", "h5", "h6", "span", "links-styles"],
  magicMove: ["magic-move", "magic-move-step"],
  mark: ["mark", "sup"],
  math: ["formula"],
  media: ["media"],
  mermaid: ["pele"],
  metrics: ["delta", "progress-bar", "stat-tiles"],
  motion: ["motion-runtime"],
  outline: ["toc", "toc-rail"],
  properties: ["properties"],
  qr: ["qr"],
  quiz: ["question", "poll", "recall"],
  social: ["post", "thread", "conversation"],
  sources: ["sources"],
  steps: ["steps", "step"],
  table: ["data-table"],
  tabs: ["tabs"],
  tests: ["tests"],
  time: ["relative-time"],
  zoom: ["zoom", "zoom-runtime"],
};

const all: Renderer<undefined> = {
  ...parts,
  annotate: part(annotate),
  calendar: part(calendar),
  comments: part(comments),
  diff: part(diff),
  quiz: part(quiz),
};
// SAFETY: each entry keeps its plugins and gets its names as the keys of `components`.
const renderer = {
  ...all,
  ...Object.fromEntries(
    Object.entries(tags).map(([key, names]) => [
      key,
      {
        ...all[key as keyof typeof tags],
        components: Object.fromEntries(names.map((name) => [name, undefined])),
      },
    ]),
  ),
} as Renderer<undefined>;

/** The parse plugins of `comark-ui/html`, without its components, styles, and scripts. */
export const plugins = (options?: PresetOptions): AnyPlugin[] =>
  register(renderer, options).plugins;

/**
 * Every name a document may write as a component: those of `comark-ui/html`'s `components`, then its `blocks`. A linter
 * needs them to report the ones it doesn't know.
 */
export const names = (options?: PresetOptions): string[] => [
  ...Object.keys(register(renderer, options).components),
  ...blocksOf(options),
];
