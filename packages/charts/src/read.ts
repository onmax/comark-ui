import type { ElementNode } from "comark";
import type { Annotation } from "comark-annotate";
import { readMark } from "comark-annotate";
import * as m from "markshape";
import { comark, sourceOf } from "markshape/comark";
import type { Data } from "../../../shared/props.ts";
import { text } from "../../../shared/text.ts";
import type { ChartType, Drawn, XKind } from "./schema.ts";
import {
  betterOf,
  ChartBlock,
  code,
  flagsOf,
  flowOf,
  ganttOf,
  isDrawn,
  kindOf,
  list,
  logOf,
  placeOf,
  PROPS,
  readNumber,
  rowsOf,
  seriesOf,
  specOf,
  targetsOf,
  TYPES,
  typeOf,
  xOf,
} from "./schema.ts";

export type { ChartType, XKind };
/** A chart as the plugin checked it and the renderer draws it. */
export interface Chart {
  type: Exclude<ChartType, "sankey">;
  title: string;
  /** The x column's header. */
  x: string;
  xKind: XKind;
  /** The headers of the columns drawn as series, in table order. */
  series: string[];
  /**
   * One row per table row: its x value and one number per series, or undefined for an empty or unreadable cell. A
   * gantt's are its start and end, and its group when it has a column of them.
   */
  rows: { x: string; values: (number | undefined)[]; group?: string }[];
  marks: ChartMark[];
  /** Whether the chart prints its numbers on its bars, steps, or dots, from `labels`. */
  labels?: boolean;
  /** Whether bars run sideways, from `horizontal`. Only bar and stacked bar charts take it. */
  horizontal?: boolean;
  /** The unit of the numbers, from `unit`: a currency sign goes before them, anything else after, as `$1.2k` or `40 ms`. */
  unit?: string;
  /** Which end of a heatmap's numbers is good, from `better`: its cells run from red through amber to green. */
  better?: "higher" | "lower";
  /** The axes on a log scale, from `log`: the numbers', `y`, the x column's when it holds numbers, or both. */
  log?: "x" | "y" | "both";
  /** How a gantt's starts and ends read: numbers, or dates kept as milliseconds since 1970 in UTC. */
  scale?: Exclude<XKind, "name">;
  /** The column of names a gantt colors its bars by. */
  group?: string;
}

/**
 * A comark-annotate annotation that points at data: the row whose x it names, and the series when it names one, or
 * for a `line`, the number on the value axis it crosses at. The renderer finds the box from the drawn chart.
 */
export interface ChartMark extends Omit<Annotation, "x" | "y" | "w" | "h"> {
  row?: number;
  series?: string;
  value?: number;
}

/** A sankey: flows between named nodes, one per row, each as wide as its amount. */
export interface FlowChart {
  type: "sankey";
  title: string;
  /** The headers of the columns a flow comes from, goes to, and its amount. */
  from: string;
  to: string;
  amount: string;
  /** Every node, in the order the table first names it; a mark's `row` is its index here. */
  nodes: string[];
  flows: { from: number; to: number; value: number }[];
  marks: ChartMark[];
  /** Whether each node prints its amount, from `labels`. */
  labels?: boolean;
}

/** A chart drawn from a Vega-Lite spec over the table: any chart Vega-Lite draws, with the table as its data. */
export interface SpecChart {
  type: "vega-lite";
  title: string;
  /** The table's headers, in order. */
  columns: string[];
  /** One object per row, keyed by header: a number where the cell reads as one, else its text, and null when empty. */
  values: Record<string, number | string | null>[];
  spec: Record<string, unknown>;
}

/**
 * One problem with a chart, and the comark-linter rule it falls under. comark-annotate checks an annotation's mark,
 * color, side, and note, so those come under its rules, as they do on a screenshot.
 */
export type Issue =
  | { rule: `comark/charts/${string}`; message: string }
  | Parameters<typeof readMark>[2][number];

// After one of these there is nothing to draw, so nothing else is said.
const STOPS = new Set([
  "missing-table",
  "invalid-spec-json",
  "too-few-columns",
  "unnamed-column",
  "duplicate-column",
  "empty-table",
  "unknown-column",
  "x-in-y",
]);
// These two follow the chart's name with no colon.
const BARE = new Set(["missing-table", "content-dropped"]);
// Only the renderer's `data` and the parent's `props` are unknown while parsing; frontmatter and meta are already here.
const later = (path: string) => /^(?:data|props)(?:\.|$)/.test(path);
const adapter = comark();

const alone = (prop: string) =>
  `\`${prop}\` takes no value. Write \`${prop}\` alone, as in \`::chart{type="bar" ${prop}}\`.`;
// A prop the schema refused, in the words of the rule it falls under.
const INVALID: Record<string, (value: string) => [kind: string, sentence: string]> = {
  type: (value) => [
    "unknown-type",
    `\`type="${value}"\` isn't a chart type. Use ${list(
      TYPES.map((type) => `\`${type}\``),
      "or",
    )}.`,
  ],
  log: (value) => [
    "invalid-log",
    `\`log="${value}"\` isn't an axis. Write \`log\` alone for the numbers' axis, \`log="x"\` for the x column's, or \`log="both"\`.`,
  ],
  labels: () => ["invalid-labels", alone("labels")],
  horizontal: () => ["invalid-horizontal", alone("horizontal")],
};

/** The rule a problem the schema found falls under, and its sentence. */
function told(issue: m.Issue, spec: boolean, groups = false): [kind: string, sentence: string] {
  const key = String(issue.path.at(-1));
  const received = text(issue.received);
  if (issue.code === "custom") return [issue.rule ?? issue.code, issue.fix ?? issue.problem];
  if (issue.code === "prop-unknown" && issue.path[0] === "marks")
    return [
      "unknown-prop",
      `${code(key)} isn't a prop of an annotation in a chart. Point at a row with \`at\`, and ${groups ? "its group" : "a column"} with \`series\`${groups ? "" : ', or cross the plot with `mark="line"` at a number with `value`'}.`,
    ];
  if (issue.code === "prop-unknown")
    return spec
      ? [
          "spec-with-props",
          `${code(key)} doesn't apply to a chart drawn from a Vega-Lite spec. Name the columns in the spec's \`encoding\` instead.`,
        ]
      : [
          "unknown-prop",
          `${code(key)} isn't a prop of \`::chart\`. Valid props: ${PROPS.join(", ")}.`,
        ];
  if (issue.code === "prop-unbound")
    return [
      "undefined-binding",
      `\`:${key}\` points at ${received}, which is undefined. Fix the path or set \`${key}\` directly.`,
    ];
  if (issue.code === "prop-invalid")
    return (
      INVALID[key]?.(received) ?? ["invalid-prop", `\`${key}\`: ${issue.problem} ${issue.fix}`]
    );
  if (issue.code === "fragment-missing")
    return [
      "missing-table",
      "has no table to draw. Put a Markdown table between `::chart` and `::`: a header row, then one row per point.",
    ];
  const names = spec ? "the spec reads columns by name" : "the name labels the chart";
  return received
    ? [
        "duplicate-column",
        `its table has two columns named ${code(received)}. Give each column its own name.`,
      ]
    : [
        "unnamed-column",
        `column ${Number(issue.path[2]) + 1} of its table has no header. Name it, since ${names}.`,
      ];
}

/**
 * Reads a `::chart` node, its props and the Markdown table inside it. Returns undefined when there's nothing to draw;
 * every problem goes to `issues` as one sentence that names the block and the fix.
 */
export function readChart(
  node: ElementNode,
  number: number,
  issues: Issue[],
  data: Data,
): Chart | FlowChart | SpecChart | undefined {
  const name = `\`::chart\` ${number}`;
  const block = adapter.from(node, { data: { ...data } });
  block.unbound = Object.fromEntries(
    Object.entries(block.unbound ?? {}).filter(([, path]) => !later(path)),
  );
  const { output, issues: all } = m.safeParse(ChartBlock, block);
  const refused = (prop: string) => (issue: m.Issue) =>
    issue.code === "prop-invalid" && issue.path[0] === prop;
  // `log="false"` is a chart with no log scale, as `labels="false"` is one that prints no numbers.
  const found = all.filter((issue) => !refused("log")(issue) || text(issue.received) !== "false");
  const unknown = (issue: m.Issue) => issue.code === "prop-unknown";
  const own = found.filter((issue) => issue.path[0] !== "marks");
  // A prop a chart doesn't take is told first, as it is the first thing written.
  const said = [...own.filter(unknown), ...own.filter((issue) => !unknown(issue))].map((issue) =>
    told(issue, "spec" in output),
  );
  const stop = said.findIndex(([kind]) => STOPS.has(kind));
  issues.push(
    ...(stop === -1 ? said : said.slice(0, stop + 1)).map(([kind, sentence]) => ({
      rule: `comark/charts/${kind}` as const,
      message: `${name}${BARE.has(kind) ? "" : ":"} ${sentence}`,
    })),
  );
  if (stop !== -1) return;
  if ("spec" in output) return readSpec(output);
  if (!isDrawn(output)) return;
  const type = typeOf(output);
  const title = text(output.title);
  const x = xOf(output);
  const marks = readMarks(name, output, found, issues);
  // A `labels` with a value it can't take prints no numbers, as `labels=false` does.
  const flags = flagsOf(found.some(refused("labels")) ? { ...output, labels: false } : output);
  if (type === "sankey") {
    const { to, amount, nodes, flows } = flowOf(output);
    return flows.length
      ? { type, title, from: x, to, amount, nodes, flows, marks, ...flags }
      : undefined;
  }
  if (type === "gantt") {
    const { span, group, scale, rows } = ganttOf(output);
    const bars = rows
      .filter((row) => row.x)
      .map(({ x, values, reversed, group }) => ({
        x,
        // A bar that ends before it starts isn't drawn, as one with no end isn't.
        values: reversed ? [undefined, undefined] : values,
        ...(group !== undefined && { group }),
      }));
    // With no bar to draw, the table shows as it is, as for any chart that can't be drawn.
    const drawn = bars.some(({ values: [start, end] }) => start !== undefined && end !== undefined);
    if (span.length !== 2 || !drawn) return;
    const grouped = group === undefined ? {} : { group };
    return {
      type,
      title,
      x,
      xKind: "name",
      series: span,
      rows: bars,
      marks,
      scale,
      ...grouped,
      ...flags,
    };
  }
  const points = rowsOf(output).filter((row) => row.x);
  const series = seriesOf(output);
  const { log } = logOf(output);
  return {
    type,
    title,
    x,
    xKind: kindOf(points.map((row) => row.x)),
    series,
    rows: points.map((row) => ({ x: row.x, values: row.values.slice(0, series.length) })),
    marks,
    ...flags,
    ...(type === "heatmap" && betterOf(output) && { better: betterOf(output) }),
    ...(output.unit && { unit: output.unit }),
    ...(log && { log }),
  };
}

/** Reads the annotations after a chart's table into marks on the rows they name, and tells each one's problems. */
function readMarks(name: string, chart: Drawn, found: m.Issue[], issues: Issue[]): ChartMark[] {
  const targets = targetsOf(chart);
  if (!targets) return [];
  const nodes = m.nodesOf(chart, "marks");
  let stamp = 1;
  return chart.marks.flatMap((props, index) => {
    const node = nodes[index];
    const source = node && sourceOf(node);
    if (!source) return [];
    const mine = found.filter(({ path }) => path[0] === "marks" && path[1] === index);
    const say = (checks: boolean) =>
      mine
        .filter((issue) => (issue.code === "custom") === checks)
        .map((issue): Issue => {
          const [kind, message] = told(issue, false, !!targets.groups);
          return { rule: `comark/charts/${kind}`, message };
        });
    const problems: Parameters<typeof readMark>[2] = [];
    const mark = readMark(source, props, problems);
    issues.push(
      ...[...say(false), ...problems, ...say(true)].map((problem) => ({
        ...problem,
        message: `${name}, annotation ${index + 1}: ${problem.message}`,
      })),
    );
    const { row, value } = placeOf(targets, props);
    if (row === undefined && value === undefined) return [];
    const series =
      !targets.groups && targets.series.includes(props.series) ? props.series : undefined;
    return [
      {
        ...mark,
        n: index + 1,
        number: mark.side ? undefined : stamp++,
        ...(value === undefined ? { row, series } : { value }),
      },
    ];
  });
}

/** A chart drawn from a Vega-Lite spec, once its schema found nothing that stops it. */
function readSpec({
  title,
  data,
  spec,
}: Partial<Extract<m.InferOutput<typeof ChartBlock>, { spec: unknown }>>): SpecChart | undefined {
  const object = spec && specOf(spec.value).object;
  if (!data || !object) return;
  const rest = { ...object };
  delete rest.data;
  return {
    type: "vega-lite",
    title: text(title),
    columns: data.headers,
    values: data.rows.map((row) =>
      Object.fromEntries(
        data.headers.map((column) => {
          const cell = row.rest[column] ?? "";
          return [column, cell ? (readNumber(cell) ?? cell) : null];
        }),
      ),
    ),
    spec: rest,
  };
}
