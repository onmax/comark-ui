import cjk from "comark-cjk";
import critic from "comark-critic";
import deflist from "comark-deflist";
import figure from "comark-figure";
import footnotes from "comark-footnotes";
import { CALLOUT_BLOCKS } from "comark-github";
import { createIcons } from "comark-icon";
import include from "comark-include";
import keys from "comark-keys";
import readingTime from "comark-reading-time";
import xref from "comark-xref";
import mermaidLimits from "./mermaid-limits.ts";
import shiki from "./shiki.ts";
import { tableLayout } from "./table-layout.ts";
import { typeset, TYPESET_TAG } from "./typeset.ts";
import type { AnyPlugin, PresetOptions, Renderer } from "./index.ts";

// A package's renderer entry, which exports the parse plugin as `default` beside its `components`, and, in HTML, the
// inline scripts those components write.
export type Part<C, O = void> = {
  default: (options?: O) => AnyPlugin;
  components: Record<string, C>;
  scripts?: readonly string[];
};

export const on = (value: unknown, fallback = true) =>
  value === undefined ? fallback : value !== false;
export const optionsOf = <T>(value: T | boolean | undefined): T | undefined =>
  value === true || value === false ? undefined : value;
// What cast, table, and tests read when they get no options: no file, so a document can't pull one off the disk.
const noFiles = { read: () => undefined };
const noBuilds = { ...noFiles, list: () => undefined };

// The blocks each plugin replaces while parsing, by the option that turns it on.
const BLOCKS: [keyof PresetOptions, string[]][] = [
  ["details", ["accordion-item", "collapsible", "details"]],
  ["metrics", ["progress", "stats"]],
  ["social", ["message"]],
  ["table", ["table"]],
  ["tabs", ["code-group", "tabs-item"]],
  ["time", ["time"]],
  ["xref", ["ref"]],
];

/** The names in `Preset.blocks` for `options`. The plugins that only the HTML entry has replace none. */
export const blocksOf = (options: PresetOptions = {}): string[] => {
  const callouts = optionsOf(options.github)?.callouts;
  return [
    ...BLOCKS.flatMap(([key, list]) => (on(options[key]) ? list : [])),
    ...(on(options.github) && on(callouts) && on(optionsOf(callouts)?.blocks)
      ? CALLOUT_BLOCKS
      : []),
  ];
};

export function register<C>(renderer: Renderer<C>, options: PresetOptions = {}) {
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
  return { plugins, components, scripts };
}
