import * as m from "markshape";
import { errorText, text } from "../../../shared/text.ts";

export const TYPES = [
  "bar",
  "stacked",
  "line",
  "area",
  "scatter",
  "dumbbell",
  "waterfall",
  "pie",
  "heatmap",
  "gantt",
  "sankey",
] as const;
export type ChartType = (typeof TYPES)[number];
/** How the x values read: dates and numbers sit on a scale, anything else is a name. */
export type XKind = "year" | "month" | "date" | "time" | "number" | "name";

export const A: Record<ChartType, string> = {
  bar: "a bar chart",
  stacked: "a stacked bar chart",
  line: "a line",
  area: "an area",
  scatter: "a scatter plot",
  dumbbell: "a dumbbell",
  waterfall: "a waterfall",
  pie: "a pie",
  heatmap: "a heatmap",
  gantt: "a gantt",
  sankey: "a sankey",
};

const KINDS: [XKind, RegExp][] = [
  ["year", /^\d{4}$/],
  ["month", /^\d{4}-\d{2}$/],
  ["date", /^\d{4}-\d{2}-\d{2}$/],
  ["time", /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/],
];
// Commas only as thousands separators, so `1,200` reads as 1200 and `1,5` is rejected rather than misread.
const NUMBER = /^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/;

export const code = (value: string) => `\`${value.replaceAll("`", "'")}\``;
export const list = (values: string[], last = "and") =>
  values.length < 2
    ? values.join("")
    : `${values.slice(0, -1).join(", ")} ${last} ${values[values.length - 1]}`;
const some = (count: number) => (count === 1 ? "one" : count);

export const readNumber = (cell: string): number | undefined =>
  NUMBER.test(cell) ? Number(cell.replaceAll(",", "")) : undefined;

const format = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 12 });

function kindOf(values: string[]): XKind {
  for (const [kind, pattern] of KINDS)
    if (values.every((value) => pattern.test(value))) return kind;
  return values.every((value) => readNumber(value) !== undefined) ? "number" : "name";
}

/** An annotation in a chart. comark-annotate reads its mark, color, side, and note, as it does on a screenshot. */
const MarkBlock = m.block("annotation", {
  description:
    "A note on a row of the chart: `at` is the row's x value, and `series` the column when it marks one cell.",
  props: {
    at: m.optional(m.string(), ""),
    series: m.optional(m.string(), ""),
    value: m.optional(m.string(), ""),
    mark: m.optional(m.string()),
    color: m.optional(m.string()),
    side: m.optional(m.string()),
  },
  fragments: { note: m.rest() },
});
const data = m.table({}, { rest: m.text() });
const isAnnotation = (node: m.Node) => node.type === "block" && node.attrs?.name === "annotation";

/** A Vega-Lite spec as it parses: the object, or why there is none. */
export function specOf(source: string): { object?: Record<string, unknown>; error?: string } {
  try {
    const spec: unknown = JSON.parse(source);
    return spec instanceof Object && !Array.isArray(spec)
      ? { object: Object.fromEntries(Object.entries(spec)) }
      : {};
  } catch (error) {
    return { error: errorText(error) };
  }
}
/** Every value of `key` in an object, however deep: the fields a spec reads, or the ones its transforms make. */
function collect(value: unknown, key: string, found: string[] = []): string[] {
  if (Array.isArray(value)) for (const item of value) collect(item, key, found);
  else if (value instanceof Object)
    for (const [name, item] of Object.entries(value)) {
      if (name === key)
        for (const part of [item].flat()) {
          const field = text(part);
          if (field) found.push(field);
        }
      collect(item, key, found);
    }
  return found;
}
/** The fields a spec reads that its table doesn't have. */
function unknownFields(source: string, columns: string[]) {
  const spec = specOf(source).object ?? {};
  // Fields made by transforms, such as a fold's `key` and `value`, are as real as the table's.
  const made = new Set([
    ...collect(spec, "as"),
    ...(collect(spec, "fold").length ? ["key", "value"] : []),
  ]);
  // A dot or a bracket reaches into nested data, which a table has none of, so only plain names are checked.
  return [...new Set(collect(spec, "field"))].filter(
    (field) => !columns.includes(field) && !made.has(field) && !/[.[\\]/.test(field),
  );
}

const drawnShape = {
  description:
    "A chart of the Markdown table inside it: the x values in one column, numbers in the others.",
  props: {
    type: m.optional(m.picklist(TYPES)),
    x: m.optional(m.string()),
    y: m.optional(m.string()),
    title: m.optional(m.string(), ""),
    description: m.optional(m.string()),
    unit: m.optional(m.string()),
    // `log` alone is the numbers' axis.
    log: m.optional(m.flag(m.picklist(["x", "y", "both"]))),
    better: m.optional(m.picklist(["higher", "lower"])),
    labels: m.optional(m.boolean()),
    horizontal: m.optional(m.boolean()),
  },
  fragments: { data, marks: m.children(MarkBlock), extra: m.rest() },
};
export const PROPS = Object.keys(drawnShape.props);
/** A chart comark-charts lays out, as its schema reads it. */
export type Drawn = m.InferOutput<ReturnType<typeof m.block<"chart", typeof drawnShape>>>;

/** One rule of a chart: an issue per sentence it finds. */
type Find<I> = (chart: I) => string | string[] | false | undefined;
const found = <I>(find: Find<I>, chart: I) => [find(chart) || []].flat().map((fix) => ({ fix }));
const rule = (id: string, find: Find<Drawn>) =>
  m.custom<Drawn>((chart) => found(find, chart), "", { id });
/** A rule of the charts with an x column and columns of numbers: every type but a gantt and a sankey. */
const plain = (id: string, find: Find<Drawn>) =>
  rule(id, (chart) => chart.type !== "gantt" && chart.type !== "sankey" && find(chart));

export const xOf = (chart: Drawn) => chart.x || (chart.data.headers[0] ?? "");
/** The columns `y` names, or every column but `x`. */
export const namedOf = (chart: Drawn) =>
  chart.y
    ? chart.y
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
    : chart.data.headers.filter((column) => column !== xOf(chart));
const unknownOf = (chart: Drawn) =>
  namedOf(chart).filter((column) => !chart.data.headers.includes(column));
const known = (columns: string[]) => list(columns.map(code));

/** One row per table row: its x value, and for each column `y` names its cell, its number, and whether it's empty. */
export const rowsOf = (chart: Drawn, columns = namedOf(chart)) =>
  chart.data.rows.map(({ rest }) => ({
    x: rest[xOf(chart)] ?? "",
    cells: columns.map((column) => rest[column] ?? ""),
    values: columns.map((column) => readNumber(rest[column] ?? "")),
    blank: columns.map((column) => !rest[column]),
  }));
const missingX = (chart: Drawn) =>
  rowsOf(chart).flatMap((row, index) =>
    row.x ? [] : `row ${index + 1} has no ${code(xOf(chart))}. Fill it in, or remove the row.`,
  );

/**
 * The shape of a `::chart`: its table, and either the props and annotations of a chart comark-charts lays out or the
 * `vega-lite` code block that draws any other chart over the table.
 */
export const ChartBlock = m.block(
  "chart",
  m.variant("spec", [
    m.pipe(
      {
        description:
          "A chart drawn from a Vega-Lite spec: a Markdown table, then the spec in a `vega-lite` code block.",
        props: { title: m.optional(m.string(), ""), description: m.optional(m.string()) },
        fragments: { data, spec: m.code({ lang: "vega-lite" }), extra: m.rest() },
      },
      m.custom(
        ({ extra }) => !extra.some(isAnnotation),
        "annotations mark charts comark-charts lays out, not one drawn from a Vega-Lite spec. Remove them, or draw the note with a `text` or `rule` layer in the spec.",
        { id: "spec-with-annotations" },
      ),
      m.custom(
        ({ extra }) => extra.every(isAnnotation),
        "drops everything inside it but its table and its Vega-Lite spec. Name the chart with `title`, say what to read in it with `description`, and write other text outside the block.",
        { id: "content-dropped" },
      ),
      m.custom(
        ({ spec }) => specOf(spec.value).error === undefined,
        ({ spec }) =>
          `its Vega-Lite spec isn't valid JSON (${specOf(spec.value).error}). Fix it, or remove the \`vega-lite\` block to let comark-charts choose the chart.`,
        { id: "invalid-spec-json" },
      ),
      m.custom(
        ({ spec }) => !!specOf(spec.value).object || specOf(spec.value).error !== undefined,
        'its Vega-Lite spec must be one JSON object, such as `{"mark": "bar", "encoding": {...}}`.',
        { id: "invalid-spec-json" },
      ),
      m.custom(
        ({ data }) => data.rows.length > 0,
        "its table has no rows. Add one row per data point; the spec draws the table.",
        { id: "empty-table" },
      ),
      m.custom(
        ({ spec }) => !("data" in (specOf(spec.value).object ?? {})),
        "its Vega-Lite spec has `data`, but a chart's data is its table, so the table replaces it. Remove `data` from the spec.",
        { id: "spec-with-data" },
      ),
      m.custom(
        ({ spec, data }) => !unknownFields(spec.value, data.headers).length,
        ({ spec, data }) => {
          const unknown = unknownFields(spec.value, data.headers);
          return `its Vega-Lite spec reads ${unknown.length > 1 ? "fields" : "field"} ${known(unknown)}, but its table has ${known(data.headers)}. Use the table's headers as field names.`;
        },
        { id: "unknown-spec-field" },
      ),
    ),
    m.pipe(
      drawnShape,
      rule(
        "content-dropped",
        ({ extra }) =>
          extra.length > 0 &&
          "drops everything inside it but its table and annotations. Name the chart with `title`, say what to read in it with `description`, and write other text outside the block.",
      ),
      rule(
        "too-few-columns",
        ({ data }) =>
          data.headers.length < 2 &&
          "its table needs at least two columns, the x values first and then the numbers.",
      ),
      rule(
        "empty-table",
        ({ data }) => !data.rows.length && "its table has a header but no rows. Add one row per point.",
      ),
      rule(
        "unknown-column",
        (chart) =>
          !chart.data.headers.includes(xOf(chart)) &&
          `\`x\` names column ${code(xOf(chart))}, but its table has ${known(chart.data.headers)}.`,
      ),
      rule("unknown-column", (chart) => {
        const missing = unknownOf(chart);
        return (
          missing.length > 0 &&
          `\`y\` names ${missing.length > 1 ? "columns" : "column"} ${known(missing)}, but its table has ${known(chart.data.headers)}. Separate several with commas, as in \`y="before, after"\`.`
        );
      }),
      rule(
        "x-in-y",
        (chart) =>
          namedOf(chart).includes(xOf(chart)) &&
          `column ${code(xOf(chart))} is both \`x\` and \`y\`. Remove it from \`y\`.`,
      ),
      plain("missing-x", missingX),
      plain("non-numeric-value", (chart) =>
        rowsOf(chart).flatMap((row, index) =>
          row.cells.flatMap((cell, column) =>
            cell && row.values[column] === undefined
              ? `row ${index + 1} has ${code(cell)} in ${code(namedOf(chart)[column]!)}, which isn't a number. Write the number alone, such as \`1200\` or \`1,200\`, and put the unit in the header, such as \`${namedOf(chart)[column]} (ms)\`.`
              : [],
          ),
        ),
      ),
      // A scatter plot may repeat an x; elsewhere a repeat is a copy-paste slip that bars would quietly add up.
      plain("duplicate-x", (chart) => {
        const xs = rowsOf(chart).map((row) => row.x);
        const again = xs.findIndex((x, index) => x && xs.indexOf(x) < index);
        const x = code(xOf(chart));
        return (
          chart.type !== "scatter" &&
          again !== -1 &&
          `rows ${xs.indexOf(xs[again]!) + 1} and ${again + 1} both have ${code(xs[again]!)} in ${x}. Give each row its own ${x}, or add the rows up into one.`
        );
      }),
    ),
  ]),
);

export { format, kindOf, KINDS, some };

/** Whether a chart is one comark-charts lays out and its table was read. */
export const isDrawn = (output: Partial<m.InferOutput<typeof ChartBlock>>): output is Drawn =>
  "marks" in output && output.data !== undefined && output.marks !== undefined;
