import type { BadgeOptions } from "comark-badge";
import type { AnnotateOptions } from "comark-annotate";
import type { ComarkPlugin } from "comark";
import type { CastOptions } from "comark-cast";
import type { ChartsOptions } from "comark-charts";
import type { ChipsOptions } from "comark-chips";
import cjk from "comark-cjk";
import type { CodeOptions } from "comark-code";
import type { CommentsOptions } from "comark-comments";
import critic, { type CriticOptions } from "comark-critic";
import deflist from "comark-deflist";
import type { DetailsOptions } from "comark-details";
import type { DiagramsOptions } from "comark-diagrams";
import type { EmbedOptions } from "comark-embed";
import figure, { type FigureOptions } from "comark-figure";
import type { FileTreeOptions } from "comark-file-tree";
import footnotes, { type FootnotesOptions } from "comark-footnotes";
import {
  CALLOUT_BLOCKS,
  HTML_TAGS,
  type CalloutsOptions,
  type ReferencesOptions,
} from "comark-github";
import { createIcons, type IconOptions, type Icons } from "comark-icon";
import include, { type IncludeOptions } from "comark-include";
import keys, { type KeysOptions } from "comark-keys";
import type { AnchorsOptions, ExternalOptions } from "comark-links";
import { KATEX_TAGS, MATHML_TAGS, type MathOptions } from "comark-mathml";
import type { MediaOptions } from "comark-media";
import type { OutlineOptions } from "comark-outline";
import type { PeleConfig } from "comark-pele";
import type { PropertiesOptions } from "comark-properties";
import type { SocialOptions } from "comark-social";
import type { QuizOptions } from "comark-quiz";
import readingTime, { type ReadingTimeOptions } from "comark-reading-time";
import type { TableOptions } from "comark-table";
import type { TabsOptions } from "comark-tabs";
import type { FilesOptions } from "comark-files";
import type { TestsOptions } from "comark-tests";
import type { BundleOptions } from "comark-bundle";
import type { TimeOptions } from "comark-time";
import xref, { type XrefOptions } from "comark-xref";
import type { ZoomOptions } from "comark-zoom";
import { componentInfo, type ComponentInfo } from "./info.ts";
import mermaidLimits, { type MermaidOptions } from "./mermaid-limits.ts";
import shiki, { type ShikiOptions } from "./shiki.ts";
import { tableLayout } from "./table-layout.ts";
import { typeset, TYPESET_TAG } from "./typeset.ts";

export { blocks, defineBlocks, readBlock } from "comark-blocks";
export { configureVega, type VegaConfiguration } from "comark-charts";
/**
 * comark-comments' styles, for marks or cards drawn outside a rendered document. The renderer adds them to a document
 * itself.
 */
export { css as commentsCss } from "comark-comments";
/** comark-critic's styles. It has no component to add them, so put them in the page yourself. */
export { css as criticCss } from "comark-critic";
export { componentInfo, type ComponentInfo, type ComponentProp } from "./info.ts";
export type { MermaidOptions } from "./mermaid-limits.ts";
export type { ShikiHighlighter, ShikiOptions } from "./shiki.ts";
export { tableLayout } from "./table-layout.ts";
export { typeset, typesetCss, typesetStylesheet, TYPESET_TAG } from "./typeset.ts";

/**
 * `false` turns a plugin off, and an object turns it on with those options. Everything but `include` is on, and cast,
 * table, tests, and bundle read no files until they get options.
 */
export type PresetOptions = {
  /** Pastes files into the Markdown before the other plugins read it. Off, since it reads from disk by default. */
  include?: IncludeOptions | boolean;
  /** HTML only: Vue, React, and Svelte have no annotate components. */
  annotate?: AnnotateOptions | boolean;
  /** A weekly calendar with Markdown details, in HTML. */
  calendar?: boolean;
  carousel?: boolean;
  /** Reads no cast files unless you pass `{ root }` or `{ read }`; inline casts render either way. */
  cast?: CastOptions | boolean;
  cjk?: boolean;
  deflist?: boolean;
  figure?: FigureOptions | boolean;
  critic?: CriticOptions | boolean;
  charts?: ChartsOptions | boolean;
  /** Pass `{ download: false }` when parsing in a browser, which may not download another site's images. */
  chips?: ChipsOptions | boolean;
  colors?: boolean;
  /**
   * HTML only: Vue, React, and Svelte have no comments components. `{ mark: "pen" }` draws suggestions with a
   * hand-drawn pen unless one sets its own `mark`.
   */
  comments?: CommentsOptions | boolean;
  /**
   * Off by default: the fences stay code and nothing leaves the process. `true` sends each diagram's source to
   * `https://kroki.io` to draw it, and `{ server }` to your own Kroki. `false` also drops the check that refuses authored
   * `::diagram` SVG.
   */
  diagrams?: DiagramsOptions | boolean;
  /**
   * Draws `mermaid` fences with comark-pele, on the server and offline. A host that renders documents it didn't write
   * can pass `{ maxDiagrams, maxSource }`: the diagrams past either limit show their source as code, each with an issue.
   */
  mermaid?: MermaidOptions | boolean;
  /** HTML only: Vue, React, and Svelte have no diff components. */
  diff?: boolean;
  /** `{ player }` plays a host's own links, such as its recordings, before the built-in providers. */
  embed?: EmbedOptions | boolean;
  footnotes?: FootnotesOptions | boolean;
  github?:
    | {
        callouts?: CalloutsOptions | boolean;
        references?: ReferencesOptions | boolean;
        html?: boolean;
      }
    | boolean;
  /** Also resolves the icons of cards, details, file trees, tabs, and code actions, so they share its options. */
  icon?: IconOptions | boolean;
  magicMove?: boolean;
  mark?: boolean;
  /** Typesets `$…$`, `$$…$$`, and `math` fences as MathML while parsing, in place of Comark's math plugin. */
  math?: MathOptions | boolean;
  details?: DetailsOptions | boolean;
  links?: { external?: ExternalOptions | boolean; anchors?: AnchorsOptions | boolean } | boolean;
  fileTree?: FileTreeOptions | boolean;
  /** `::files` as a file browser: the tree of fenced code blocks' paths beside the selected file. Markdown files show as prose. */
  files?: FilesOptions | boolean;
  fields?: boolean;
  properties?: PropertiesOptions | boolean;
  /**
   * `::post` as a static card for X, Bluesky, Mastodon, Threads, LinkedIn, Discord, Slack, Teams, or any site. `{ fetch: true }` fills posts
   * with a `url` from the platform while parsing; off by default, so parsing makes no request.
   */
  social?: SocialOptions | boolean;
  /** HTML only: Vue, React, and Svelte have no quiz components. */
  quiz?: QuizOptions | boolean;
  keys?: KeysOptions | boolean;
  badge?: BadgeOptions | boolean;
  media?: MediaOptions | boolean;
  metrics?: boolean;
  /** Reads no data files unless you pass `{ root }` or `{ read }`; CSV fences render either way. */
  table?: TableOptions | boolean;
  cards?: boolean;
  qr?: boolean;
  sources?: boolean;
  steps?: boolean;
  readingTime?: ReadingTimeOptions | boolean;
  tabs?: TabsOptions | boolean;
  /** `{ rail: true }` adds a side outline beside the text of every document with two headings or more. Off by default. */
  outline?: OutlineOptions | boolean;
  xref?: XrefOptions | boolean;
  /** Reads no JUnit reports unless you pass `{ root }` or `{ read }`; inline reports render either way. */
  tests?: TestsOptions | boolean;
  /** `::git-graph` around pasted `git log --graph --oneline --decorate --parents` output, with `#commit-<sha>` notes for backports and more. */
  gitGraph?: boolean;
  /** Reads no builds unless you pass `{ root }`, or `{ read, list }` in a runtime without a disk. */
  bundle?: BundleOptions | boolean;
  /** `:time[2026-10-12]` as relative time: "3 days ago", a date past `threshold`, and the full date in a tooltip. */
  time?: TimeOptions | boolean;
  zoom?: ZoomOptions | boolean;
  /**
   * The motion of ViteHub UI: buttons and links squash when pressed, a selected tab's surface slides to it, a chevron
   * turns, a tooltip rises from its trigger, and a zoomed picture travels from its place. `false` leaves the blocks
   * still, as they are without a script.
   */
  motion?: boolean;
  /**
   * Highlights fenced code with your own Shiki, before comark-code. Off unless you pass one, so the preset bundles no
   * grammars. A host that renders documents it didn't write can pass `{ maxBlocks, maxSource }`: the blocks past either
   * limit show without colors, each with an issue.
   */
  shiki?: ShikiOptions | false;
  code?: CodeOptions | boolean;
  codeNotes?: boolean;
  /**
   * The text around the blocks, from shadcn/typeset on the same tokens: headings, paragraphs, lists, tables, code, and
   * quotes. `false` leaves the text to your own styles.
   */
  typeset?: boolean;
  /**
   * Lays out the document's Markdown tables from their cells: short columns stay on one line and as narrow as their
   * cells, long ones share the rest by how much text they hold, a table wider than the text grows into the room beside
   * it, and one whose prose would read a few words a line stacks it. It only adds data attributes and a wrapping `div`,
   * which the typeset styles.
   */
  tableLayout?: boolean;
};

// oxlint-disable-next-line no-explicit-any -- each plugin types its own meta, as in Comark's ParserOptions.
export type AnyPlugin = ComarkPlugin<any, any>;
// A package's renderer entry, which exports the parse plugin as `default` beside its `components`, and, in HTML, the
// inline scripts those components write.
type Part<C, O = void> = {
  default: (options?: O) => AnyPlugin;
  components: Record<string, C>;
  scripts?: readonly string[];
};

/** One renderer's entry of each package with components, by the option that turns it on. */
export type Renderer<C> = {
  annotate?: Part<C, AnnotateOptions>;
  calendar?: Part<C>;
  carousel: Part<C>;
  cast: Part<C, CastOptions>;
  charts: Part<C, ChartsOptions>;
  chips: Part<C, ChipsOptions>;
  colors: Part<C>;
  comments?: Part<C, CommentsOptions>;
  diagrams: Part<C, DiagramsOptions>;
  mermaid: Part<C, PeleConfig>;
  diff?: Part<C>;
  embed: Part<C, EmbedOptions>;
  github: {
    callouts: (options?: CalloutsOptions) => AnyPlugin;
    references: (options?: ReferencesOptions) => AnyPlugin;
    html: () => AnyPlugin;
    components: Record<string, C>;
  };
  icon: Part<C, IconOptions | Icons>;
  details: Part<C, DetailsOptions>;
  links: {
    external: (options?: ExternalOptions) => AnyPlugin;
    anchors: (options?: AnchorsOptions) => AnyPlugin;
    components: Record<string, C>;
  };
  fileTree: Part<C, FileTreeOptions>;
  fields: Part<C>;
  properties: Part<C, PropertiesOptions>;
  social: Part<C, SocialOptions>;
  quiz?: Part<C, QuizOptions>;
  badge: Part<C, BadgeOptions>;
  magicMove: Part<C>;
  mark: Part<C>;
  math: Part<C, MathOptions>;
  media: Part<C, MediaOptions>;
  metrics: Part<C>;
  table: Part<C, TableOptions>;
  cards: Part<C, { iconResolver?: Icons }>;
  qr: Part<C>;
  sources: Part<C>;
  steps: Part<C>;
  tabs: Part<C, TabsOptions>;
  files: Part<C, FilesOptions>;
  outline: Part<C, OutlineOptions>;
  tests: Part<C, TestsOptions>;
  gitGraph: Part<C>;
  bundle: Part<C, BundleOptions>;
  time: Part<C, TimeOptions>;
  zoom: Part<C, ZoomOptions>;
  motion: Part<C>;
  code: Part<C, CodeOptions>;
  codeNotes: Part<C>;
  /** The component that writes the typeset styles into the document, as `typeset-styles`. */
  typeset: C;
};

export type Preset<C> = {
  plugins: AnyPlugin[];
  components: Record<string, C>;
  /**
   * Every tag but `components`' that a document parsed with `plugins` can hold: Markdown's own, the raw HTML that
   * GitHub's `html` plugin keeps, and the plain elements the plugins draw with. With `components`' names, it's the
   * allowlist a host that sanitizes the tree needs. With GitHub's `html` off, raw HTML is left to the host.
   */
  tags: string[];
  /**
   * The blocks a document may write that the plugins turn into other nodes while parsing, such as `::code-group`. A
   * linter that reports unknown components needs them beside `components`' names.
   */
  blocks: string[];
  /**
   * The text of every inline `<script>` the components can write, for the plugins that are on, each once. A page with a
   * strict Content Security Policy allows them by hash, or adds its nonce to each `<script>` whose text is one of them.
   * Only the HTML entry writes inline scripts; the Vue, React, and Svelte components run theirs on mount, so theirs is
   * empty.
   */
  scripts: string[];
  /**
   * What an editor shows for each block the plugins read and the renderer draws, as `componentInfo()` returns it, for
   * `ComarkEditor`'s `components`.
   */
  componentInfo: Record<string, ComponentInfo>;
};

const words = (text: string) => text.split(" ");
// What Comark's own parse writes, its task lists' checkboxes included.
const MARKDOWN_TAGS = words(
  "a blockquote br code del em h1 h2 h3 h4 h5 h6 hr img input li ol p pre span strong table tbody td th thead tr ul",
);
// The plain elements each plugin writes into the tree, by the option that turns it on.
const TAGS: [keyof PresetOptions, string[]][] = [
  ["tableLayout", words("div")],
  ["carousel", words("div figcaption figure img")],
  ["codeNotes", words("div span")],
  ["critic", words("del ins mark")],
  ["deflist", words("dd dl dt")],
  ["figure", words("figcaption figure")],
  ["footnotes", words("section sup")],
  ["keys", words("kbd")],
  ["mark", words("mark sup")],
  ["metrics", words("dd div dt")],
  ["outline", words("a div li ul")],
  ["properties", words("dd div dt time")],
  ["social", words("a br details div img li ol p span summary time")],
  [
    "quiz",
    words(
      "div quiz-after quiz-answer quiz-explain quiz-hint quiz-label quiz-option quiz-options quiz-picture quiz-prompt quiz-rationale",
    ),
  ],
  ["sources", words("ol sup")],
  ["table", words("button div span")],
  ["files", words("a button div header li nav section span ul")],
  ["tabs", words("div tabs-item")],
  ["tests", words("details div summary")],
  ["gitGraph", words("b code div span")],
  ["bundle", words("details div span summary")],
  ["xref", words("caption figcaption figure")],
];
// The blocks each plugin replaces while parsing, by the option that turns it on.
const BLOCKS: [keyof PresetOptions, string[]][] = [
  ["details", words("accordion-item collapsible details")],
  ["metrics", words("progress stats")],
  ["social", words("message")],
  ["table", words("table")],
  ["tabs", words("code-group tabs-item")],
  ["time", words("time")],
  ["xref", words("ref")],
];

const on = (value: unknown, fallback = true) => (value === undefined ? fallback : value !== false);
const optionsOf = <T>(value: T | boolean | undefined): T | undefined =>
  value === true || value === false ? undefined : value;
// What cast, table, and tests read when they get no options: no file, so a document can't pull one off the disk.
const noFiles = { read: () => undefined };
const noBuilds = { ...noFiles, list: () => undefined };

/** Builds a renderer's preset. Use the one from `comark-ui/html`, `/vue`, `/react`, or `/svelte`. */
export function preset<C>(renderer: Renderer<C>, options: PresetOptions = {}): Preset<C> {
  const plugins: AnyPlugin[] = [];
  const components: Record<string, C> = {};
  const scripts = new Set<string>();
  const add = <O>(
    part: Part<C, O> | undefined,
    value: O | boolean | undefined,
    settings = optionsOf(value),
  ) => {
    if (!part || !on(value)) return;
    plugins.push(part.default(settings));
    Object.assign(components, part.components);
    for (const script of part.scripts ?? []) scripts.add(script);
  };
  const parse = <O>(plugin: (options?: O) => AnyPlugin, value: O | boolean | undefined) => {
    if (on(value)) plugins.push(plugin(optionsOf(value)));
  };
  const icons = createIcons(optionsOf(options.icon));

  // The order is the one the docs site renders with. Include goes first, so the others read what it pastes, and
  // code goes late, after every plugin that writes code blocks.
  if (on(options.include, false)) plugins.push(include(optionsOf(options.include)));
  add(renderer.annotate, options.annotate);
  add(renderer.calendar, options.calendar);
  add(renderer.carousel, options.carousel);
  add(renderer.cast, options.cast, optionsOf(options.cast) ?? noFiles);
  parse(cjk, options.cjk);
  parse(deflist, options.deflist);
  parse(figure, options.figure);
  parse(critic, options.critic);
  add(renderer.charts, options.charts);
  // Before social, tests, and bundle, which draw native `details` that aren't `::details` blocks.
  add(renderer.details, options.details, { iconResolver: icons, ...optionsOf(options.details) });
  // Before chips, which leaves the links a post draws as links, since a post shows them as its platform does.
  add(renderer.social, options.social);
  // Before chips, so the links in the box become chips like the document's own.
  add(renderer.properties, options.properties);
  add(renderer.chips, options.chips);
  add(renderer.colors, options.colors);
  // Drawing sends the source to a third-party server, so the preset only does it when asked.
  add(
    renderer.diagrams,
    options.diagrams,
    options.diagrams === undefined ? { draw: false } : optionsOf(options.diagrams),
  );
  if (on(options.mermaid)) {
    const { maxDiagrams, maxSource, ...pele } = optionsOf(options.mermaid) ?? {};
    add(renderer.mermaid, true, pele);
    // Before code, which reads the code blocks it turns diagrams back into.
    if (maxDiagrams !== undefined || maxSource !== undefined)
      plugins.push(mermaidLimits({ maxDiagrams, maxSource }));
  }
  add(renderer.diff, options.diff);
  add(renderer.embed, options.embed);
  parse(footnotes, options.footnotes);
  if (on(options.github)) {
    const github = optionsOf(options.github) ?? {};
    if (on(github.callouts)) {
      plugins.push(renderer.github.callouts(optionsOf(github.callouts)));
      Object.assign(components, renderer.github.components);
    }
    if (on(github.references))
      plugins.push(renderer.github.references(optionsOf(github.references)));
    if (on(github.html)) plugins.push(renderer.github.html());
  }
  add(renderer.icon, options.icon, icons);
  add(renderer.mark, options.mark);
  add(renderer.math, options.math);
  if (on(options.links)) {
    const links = optionsOf(options.links) ?? {};
    if (on(links.external)) plugins.push(renderer.links.external(optionsOf(links.external)));
    if (on(links.anchors)) plugins.push(renderer.links.anchors(optionsOf(links.anchors)));
    // Headings draw the anchors, and the rest the new-tab warning, so either plugin needs them.
    if (on(links.external) || on(links.anchors))
      Object.assign(components, renderer.links.components);
  }
  add(renderer.fileTree, options.fileTree, { iconResolver: icons, ...optionsOf(options.fileTree) });
  add(renderer.fields, options.fields);
  parse(keys, options.keys);
  add(renderer.badge, options.badge);
  add(renderer.media, options.media);
  add(renderer.metrics, options.metrics);
  add(renderer.table, options.table, optionsOf(options.table) ?? noFiles);
  add(renderer.cards, options.cards, { iconResolver: icons });
  add(renderer.qr, options.qr);
  add(renderer.sources, options.sources);
  add(renderer.steps, options.steps);
  add(renderer.quiz, options.quiz);
  parse(readingTime, options.readingTime);
  add(renderer.tabs, options.tabs, { iconResolver: icons, ...optionsOf(options.tabs) });
  add(renderer.magicMove, options.magicMove);
  add(renderer.outline, options.outline);
  parse(xref, options.xref);
  add(renderer.tests, options.tests, optionsOf(options.tests) ?? noFiles);
  add(renderer.gitGraph, options.gitGraph);
  add(renderer.bundle, options.bundle, optionsOf(options.bundle) ?? noBuilds);
  add(renderer.time, options.time);
  add(renderer.zoom, options.zoom);
  add(renderer.motion, options.motion);
  add(renderer.files, options.files, { iconResolver: icons, ...optionsOf(options.files) });
  // After every plugin that writes code blocks, and before code, which reads the lines it draws.
  if (options.shiki) plugins.push(shiki(options.shiki));
  add(renderer.code, options.code, { iconResolver: icons, ...optionsOf(options.code) });
  add(renderer.codeNotes, options.codeNotes);
  // Last of the plugins that draw, since it wraps the document's blocks in one root when a card needs the margin.
  add(renderer.comments, options.comments);
  // After comments, which may wrap the tables in its root.
  parse(tableLayout, options.tableLayout);
  if (on(options.typeset)) {
    plugins.push(typeset());
    components[TYPESET_TAG] = renderer.typeset;
  }
  // Annotate, calendar, comments, diff, and quiz have no Vue, React, or Svelte renderer, so those presets leave them out.
  const { annotate, calendar, comments, diff, quiz } = renderer;
  const absent = Object.entries({ annotate, calendar, comments, diff, quiz }).flatMap(
    ([key, part]) => (part ? [] : [key]),
  );
  const enabled = (key: keyof PresetOptions) =>
    on(options[key], key !== "include") && !absent.includes(key);
  const tags = new Set([
    ...MARKDOWN_TAGS,
    ...(on(options.github) && on(optionsOf(options.github)?.html) ? HTML_TAGS : []),
    ...TAGS.flatMap(([key, list]) => (enabled(key) ? list : [])),
    // A formula's MathML, and KaTeX's boxes when the math is typeset as its HTML.
    ...(enabled("math") ? MATHML_TAGS : []),
    ...(enabled("math") && (optionsOf(options.math)?.output ?? "mathml") !== "mathml"
      ? KATEX_TAGS
      : []),
  ]);
  const calloutOptions = optionsOf(options.github)?.callouts;
  const calloutBlocks =
    on(options.github) && on(calloutOptions) && on(optionsOf(calloutOptions)?.blocks);
  const blocks = [
    ...BLOCKS.flatMap(([key, list]) => (enabled(key) ? list : [])),
    ...(calloutBlocks ? CALLOUT_BLOCKS : []),
  ];
  const info = componentInfo({
    ...options,
    ...Object.fromEntries(absent.map((key) => [key, false])),
  });
  if (absent.includes("annotate")) delete info.annotation;
  return {
    plugins,
    components,
    tags: [...tags],
    blocks,
    scripts: [...scripts],
    componentInfo: info,
  };
}
