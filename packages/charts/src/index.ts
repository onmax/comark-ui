import type { ElementNode, Node } from "comark";
import { defineComarkPlugin } from "comark";
import type { Annotation } from "comark-annotate";
import type { Box, draw } from "./draw.ts";
import type { Chart, FlowChart, Issue } from "./read.ts";
import { readChart } from "./read.ts";
import { dataOf, propsOf } from "../../../shared/props.ts";
import { attr } from "../../../shared/html.ts";
import { childrenOf, isElement } from "../../../shared/nodes.ts";
import { errorText, hash, text } from "../../../shared/text.ts";
import { report } from "../../../shared/issues.ts";

export type { Chart, ChartType, FlowChart, SpecChart, XKind } from "./read.ts";

export type ChartsMeta = {
  /** One readable sentence per problem with a `::chart`. Other plugins add theirs too. */
  issues: string[];
  /** The comark-linter rule of each issue, by its sentence, so the linter reports it under its own code. */
  issueRules: Record<string, string>;
};

export interface ChartsOptions {
  /** Draw each chart while parsing. Off, the plugin only checks them, as comark-linter does. Defaults to true. */
  draw?: boolean;
}

export interface VegaConfiguration {
  schemes?: Record<string, string[] | ((fraction: number) => string)>;
  formatLocale?: object;
  timeFormatLocale?: object;
}

/** Sets shared defaults on the bundled Vega runtime. Await this before parsing charts. */
export async function configureVega(config: VegaConfiguration): Promise<void> {
  const { configure } = await import("./draw.ts");
  configure(config);
  configured++;
  for (const key of [...drawings.keys()]) forget(key);
}

/** What the plugin writes on a `::chart` it drew; the renderers read these and nothing else. */
export interface DrawnChart {
  type: string;
  title: string;
  /** What to read in the chart, printed under its title, from `description`. */
  description?: string;
  /** The chart's accessible name: its title, or what it draws. */
  label: string;
  svg: string;
  /** Its comark-annotate marks, placed on the SVG. Only `@comark/html` draws them. */
  marks?: Annotation[];
}

type Drawing = Awaited<ReturnType<typeof draw>>;

// Drawing takes about 30 ms a chart, and a streamed reply or a live preview parses the same finished charts again on
// many updates. A drawing is kept by the chart it came from, oldest out past either bound, and every hit is a copy.
const MAX_DRAWINGS = 256;
const MAX_CHARS = 8_000_000;
const drawings = new Map<string, { svg: string; boxes: [number, Box][] }>();
let kept = 0;
let configured = 0;

const forget = (key: string) => {
  const old = drawings.get(key);
  if (old) kept -= key.length + old.svg.length;
  drawings.delete(key);
};

async function drawOnce(chart: Chart | FlowChart, make: () => Promise<Drawing>): Promise<Drawing> {
  // An empty cell and a number too big to read have no JSON form of their own. An object with a key no chart has stands
  // in for them, so no text in a document can equal it.
  const key = JSON.stringify(chart, (_, value) =>
    [undefined, NaN, Infinity, -Infinity].includes(value) ? { "\0": String(value) } : value,
  );
  let entry = drawings.get(key);
  if (!entry) {
    const at = configured;
    const made = await make();
    entry = { svg: made.svg, boxes: [...made.boxes] };
    // A drawing started before `configureVega()` ran may carry the old locale.
    if (at !== configured || key.length + entry.svg.length > MAX_CHARS / 4) return made;
    forget(key);
    kept += key.length + entry.svg.length;
  } else drawings.delete(key);
  drawings.set(key, entry);
  for (const oldest of drawings.keys()) {
    if (drawings.size <= MAX_DRAWINGS && kept <= MAX_CHARS) break;
    forget(oldest);
  }
  return { svg: entry.svg, boxes: new Map(entry.boxes.map(([n, box]) => [n, { ...box }])) };
}

// A chart's number counts from 1 in document order.
function eachChart(nodes: Node[], visit: (node: ElementNode, number: number) => void) {
  let count = 0;
  const walk = (children: Node[]) => {
    for (const node of children) {
      if (!isElement(node)) continue;
      // A chart's table can hold another, which the renderers print too.
      if (node[0] === "chart") visit(node, ++count);
      walk(childrenOf(node));
    }
  };
  walk(nodes);
}

// Streaming reuses finished nodes whose original props and annotations have already been replaced.
// Bound charts need the source again because an earlier plugin can change the document's metadata.
const processed = new WeakMap<ElementNode, { issues: Issue[] } | { source: ElementNode }>();
const bound = (node: ElementNode) => Object.keys(node[1]).some((key) => key.startsWith(":"));

/**
 * Checks and draws every `::chart`: its props, and the Markdown table it draws. Problems are added to `meta.issues`.
 * A drawn chart keeps only its table as content and carries its SVG in its attributes, so every renderer only places
 * it, and Vega never reaches the browser.
 */
export default /* @__PURE__ */ defineComarkPlugin<ChartsOptions | void, ChartsMeta>((options) => ({
  name: "comark-charts",
  async post(state) {
    const { tree } = state;
    const problems: Issue[][] = [];
    const found: { node: ElementNode; number: number }[] = [];
    eachChart(tree.nodes, (node, number) => found.push({ node, number }));
    for (const { node, number } of found) {
      const previous = processed.get(node);
      if (previous && "issues" in previous) {
        problems.push(previous.issues);
        continue;
      }
      if (previous) node.splice(0, node.length, ...previous.source);
      const issues: Issue[] = [];
      problems.push(issues);
      const data = dataOf(tree);
      const chart = readChart(node, number, issues, data);
      const table = childrenOf(node).find(
        (child): child is ElementNode => isElement(child) && child[0] === "table",
      );
      if (options?.draw === false) {
        // The renderers print these as they are, so only a chart this plugin drew may carry them.
        delete node[1].svg;
        delete node[1].marks;
        continue;
      }
      if (!previous) {
        const dynamic =
          bound(node) ||
          childrenOf(node).some(
            (child) => isElement(child) && child[0] === "annotation" && bound(child),
          );
        processed.set(node, dynamic ? { source: [...node] } : { issues });
      }
      if (!chart || !table) {
        // Nothing to draw: the renderers show the content as it is.
        node[1] = {};
        continue;
      }
      const spec = chart.type === "vega-lite";
      const label =
        chart.title ||
        (spec
          ? `chart of ${chart.columns.join(", ")}`
          : chart.type === "sankey"
            ? `sankey chart of ${chart.amount} from ${chart.from} to ${chart.to}`
            : chart.type === "gantt"
              ? `gantt chart of ${chart.x}, from ${chart.series.join(" to ")}`
              : `${chart.type} chart of ${chart.series.join(", ")} by ${chart.x}`);
      let drawn: Awaited<ReturnType<typeof draw>>;
      try {
        // Flint and Vega take hundreds of milliseconds to load, so a document with no chart never loads them.
        // A spec may read the clock or draw at random, so only the charts this package lays out are kept.
        drawn = spec
          ? { ...(await (await import("./draw.ts")).drawSpec(chart)), boxes: new Map() }
          : await drawOnce(chart, async () =>
              chart.type === "sankey"
                ? (await import("./sankey.ts")).drawSankey(chart)
                : (await import("./draw.ts")).draw(chart),
            );
        drawn.svg = stableIds(drawn.svg, number);
      } catch (error) {
        const fix = spec
          ? "Check its Vega-Lite spec against https://vega.github.io/vega-lite/docs/"
          : "Check the table, or report it at https://github.com/onmax/comark-ui/issues";
        issues.push({
          rule: "comark/charts/draw-failed",
          message: `\`::chart\` ${number} couldn't be drawn (${errorText(error)}), so it shows its table alone. ${fix}.`,
        });
        node.splice(1, node.length - 1, {}, table);
        continue;
      }
      // Marks the chart couldn't place, such as one on an empty cell, are left out rather than drawn in a corner.
      const marks = spec
        ? []
        : chart.marks.flatMap((mark) => {
            const box = drawn.boxes.get(mark.n);
            return box ? [{ ...mark, ...box }] : [];
          });
      const description = text(propsOf(node, data).description);
      const attrs: DrawnChart = {
        type: chart.type,
        title: chart.title,
        ...(description && { description }),
        label,
        svg: drawn.svg.replace("<svg", `<svg role="img" aria-label="${attr(label)}"`),
        ...(marks.length && { marks }),
      };
      node.splice(1, node.length - 1, { ...attrs }, table);
    }
    report(tree.meta, problems.flat());
  },
}));

/**
 * Vega numbers its clip paths with a counter that runs on across renders, so the same chart drew new ids each time.
 * A drawing hash and its document position keep ids apart even for identical charts, and the same between renders.
 */
function stableIds(svg: string, number: number): string {
  const ids = new Map<string, number>();
  for (const [, id] of svg.matchAll(/ id="([^"]+)"/g)) if (!ids.has(id!)) ids.set(id!, ids.size);
  if (!ids.size) return svg;
  // One pass over the SVG, since a stacked chart has a clip path per bar.
  const swap = (rename: (at: number) => string) =>
    svg.replace(
      / id="([^"]+)"|url\(#([^)"\s]+)\)/g,
      (found, id: string | undefined, used: string) => {
        const at = ids.get(id ?? used);
        if (at === undefined) return found;
        return id === undefined ? `url(#${rename(at)})` : ` id="${rename(at)}"`;
      },
    );
  const prefix = `cch-${hash(swap(() => ""))}-${number}`;
  return swap((at) => `${prefix}-${at}`);
}
