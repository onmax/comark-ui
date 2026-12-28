import * as m from "markshape";
import { typeOf as nodeKind } from "markshape/comark";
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

export function kindOf(values: string[]): XKind {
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
  fragments: { note: m.richText() },
});
const data = m.table({}, { rest: m.text() });
const isAnnotation = (node: m.Node) => nodeKind(node) === "block" && node[0] === "annotation";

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
    // A direction on a heatmap; the `invalid-better` rules say which, since any other chart has no cells to color.
    better: m.optional(m.string()),
    labels: m.optional(m.boolean()),
    horizontal: m.optional(m.boolean()),
  },
  fragments: { data, marks: m.array(MarkBlock), extra: m.richText() },
};
export const PROPS = Object.keys(drawnShape.props);
/** A chart comark-charts lays out, as its schema reads it. */
export type Drawn = m.InferOutput<ReturnType<typeof m.block<"chart", typeof drawnShape>>>;

/** One rule of a chart: an issue per sentence it finds. */
type Find<I> = (chart: I) => string | string[] | false | undefined;
const rule = <I = Drawn>(id: string, find: Find<I>) =>
  m.check<I>((chart) => [find(chart) || []].flat().map((fix) => ({ fix })), "", { id });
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
function missingX(chart: Drawn) {
  const x = xOf(chart);
  return chart.data.rows.flatMap(({ rest }, index) =>
    rest[x] ? [] : `row ${index + 1} has no ${code(x)}. Fill it in, or remove the row.`,
  );
}

function duplicate<T>(rows: T[], keyOf: (row: T) => string) {
  const firstOf = new Map<string, number>();
  for (const [again, row] of rows.entries()) {
    const key = keyOf(row);
    if (!key) continue;
    const first = firstOf.get(key);
    if (first !== undefined) return { first, again, row, key };
    firstOf.set(key, again);
  }
}

const points = (chart: Drawn) => rowsOf(chart).filter((row) => row.x);

// Why a chart can't be the type it names, so it is drawn as bars.
const TYPED: [id: string, find: Find<Drawn>][] = [
  [
    "non-numeric-x",
    (chart) =>
      chart.type === "scatter" &&
      kindOf(points(chart).map((row) => row.x)) !== "number" &&
      `a scatter plot needs numbers in ${code(xOf(chart))}, its \`x\`. Use \`type="bar"\`, or make \`x\` a column of numbers.`,
  ],
  [
    "too-few-series",
    (chart) =>
      chart.type === "dumbbell" &&
      namedOf(chart).length < 2 &&
      `a dumbbell joins two or more columns of numbers per row, such as \`before\` and \`after\`, and this one has ${code(namedOf(chart)[0]!)}. Add a column, or use \`type="bar"\`.`,
  ],
  [
    "too-few-rows",
    (chart) =>
      (chart.type === "line" || chart.type === "area") &&
      points(chart).length < 2 &&
      `${A[chart.type]} needs at least two rows to draw, and this one has one. Add a row, or use \`type="bar"\`.`,
  ],
  [
    "invalid-pie-values",
    (chart) =>
      chart.type === "pie" &&
      points(chart).every((row) => !row.values[0]) &&
      `a pie of ${code(namedOf(chart)[0]!)} has nothing to divide, since every number is 0 or empty. Use \`type="bar"\`, or check the numbers.`,
  ],
  [
    "invalid-pie-values",
    (chart) =>
      chart.type === "pie" &&
      points(chart).some((row) => (row.values[0] ?? 0) < 0) &&
      `a pie can't show negative numbers. Use \`type="bar"\` for ${code(namedOf(chart)[0]!)}.`,
  ],
];
/** The type a chart is drawn as. */
export const typeOf = (chart: Drawn): ChartType =>
  TYPED.some(([, find]) => find(chart)) ? "bar" : (chart.type ?? "bar");
const single = (chart: Drawn) => chart.type === "pie" || chart.type === "waterfall";
/** The columns a chart draws: all that `y` names, or the first for a pie and a waterfall. */
export const seriesOf = (chart: Drawn) => namedOf(chart).slice(0, single(chart) ? 1 : undefined);

/** Add the numbers as readers see them in decimal, rounding only the final total to a Number. */
function sumDecimals(values: number[]): number {
  if (!values.every(Number.isFinite)) return values.reduce((sum, value) => sum + value, 0);
  const decimals = values.map((value) => {
    const [mantissa, exponent = "0"] = String(value).split("e");
    const fraction = mantissa!.split(".")[1]?.length ?? 0;
    return {
      coefficient: BigInt(mantissa!.replace(".", "")),
      exponent: Number(exponent) - fraction,
    };
  });
  const exponent = Math.min(...decimals.map((value) => value.exponent));
  const coefficient = decimals.reduce(
    (sum, value) => sum + value.coefficient * 10n ** BigInt(value.exponent - exponent),
    0n,
  );
  return Number(`${coefficient}e${exponent}`);
}
/**
 * A waterfall's first row is its start total and its last row its end total, so the last must be the first plus every
 * change between them, as a reader checks it.
 */
function total(chart: Drawn) {
  if (chart.type !== "waterfall") return;
  const rows = points(chart);
  if (rows.length < 2) return;
  const values = rows.map((row) => row.values[0] ?? 0);
  const sum = sumDecimals(values.slice(0, -1));
  const end = values.at(-1) ?? 0;
  if (end === sum) return;
  const round = (value: number) =>
    value.toLocaleString("en-US", { maximumFractionDigits: 12, useGrouping: false });
  return `a waterfall's last row is its end total, and ${code(rows.at(-1)!.x)} is ${round(end)} while ${code(rows[0]!.x)} and the changes after it add up to ${round(sum)}. Fix the total, add the missing change, or end the table with a total row of ${round(sum)}.`;
}

// A log scale spreads numbers that span orders of magnitude, such as costs or timings, along a line or a scatter
// plot's axes and a bar chart's values. Stacks, areas, and pies add up, and a log scale has no zero to add from.
const LOGGED = new Set<ChartType>(["line", "scatter", "bar"]);
const SUMMED = new Set<ChartType>(["area", "stacked", "pie", "waterfall"]);
/** The axes a chart puts on a log scale, from `log`, and why it can't be used as written. */
export function logOf(chart: Drawn): { log?: "x" | "y" | "both"; problems: string[] } {
  const type = typeOf(chart);
  const problems: string[] = [];
  let log = chart.log === true ? "y" : chart.log;
  if (!log) return { problems };
  if (!LOGGED.has(type))
    return {
      problems: [
        `${A[type]} can't use a log scale${SUMMED.has(type) ? ", since its parts add up from zero" : ""}. Remove \`log\`, or use \`type="bar"\` or \`type="line"\`.`,
      ],
    };
  const rows = points(chart);
  if (log !== "y" && (kindOf(rows.map((row) => row.x)) !== "number" || type === "bar")) {
    problems.push(
      `\`log="${log}"\` puts the x column on a log scale, and only a line or a scatter plot over numbers has one. Use \`log\` alone for the numbers' axis.`,
    );
    if (log === "x") return { problems };
    log = "y";
  }
  const values = rows.flatMap((row) => row.values.filter((cell) => cell !== undefined));
  const xs = rows.map((row) => readNumber(row.x) ?? 0);
  const below = [...(log !== "x" ? values : []), ...(log !== "y" ? xs : [])].find(
    (number) => number <= 0,
  );
  if (below === undefined) return { log, problems };
  problems.push(
    `a log scale has no place for ${format(below)}, since it only holds numbers above 0. Remove \`log\`, or leave the cell empty.`,
  );
  return { problems };
}

// The types with bars, steps, or dots to print a number on; lines, areas, scatter plots, and pies are read off their axis
// or legend and the data table.
const LABELED = new Set<ChartType>([
  "bar",
  "stacked",
  "waterfall",
  "dumbbell",
  "heatmap",
  "gantt",
  "sankey",
]);
/** Which end of a heatmap's numbers is good, from `better`. */
export const betterOf = ({ better }: Drawn) =>
  better === "higher" || better === "lower" ? better : undefined;
const sideways = (type: ChartType) => type === "bar" || type === "stacked";
/** Whether a chart prints its numbers and runs sideways. Bars print them unless told not to with `labels=false`. */
export function flagsOf(chart: Drawn): { labels?: true; horizontal?: true } {
  const type = typeOf(chart);
  const labels =
    chart.labels === undefined
      ? sideways(type) || type === "heatmap"
      : chart.labels && LABELED.has(type);
  return {
    ...(labels && { labels: true }),
    ...(chart.horizontal && sideways(type) && { horizontal: true }),
  };
}

type Told = [id: string, fix: string];
/** One check for a walk over a chart's rows or annotations: each sentence is an issue under its own rule, in the order found. */
const walk = (find: (chart: Drawn) => [...Told, path?: (string | number)[]][]) =>
  m.check<Drawn>((chart) => find(chart).map(([id, fix, path]) => ({ id, fix, path })), "");
// A column is of one kind when most of its cells are, so a typo in one is reported rather than taking the column.
const mostly = (cells: string[], is: (cell: string) => boolean) =>
  cells.filter(is).length * 2 >= cells.length;

const dated = (cell: string) => KINDS.some(([, pattern]) => pattern.test(cell));

/** Milliseconds since 1970 for a date as a table writes it, in UTC, so a chart reads the same wherever it's drawn. */
function readDate(cell: string) {
  if (!dated(cell)) return;
  // Date.parse moves a day the month doesn't have, such as `2026-02-31`, into the next month.
  const [year, month, day] = cell.slice(0, 10).split("-").map(Number);
  if (day !== undefined && new Date(Date.UTC(year!, month! - 1, day)).getUTCDate() !== day) return;
  // A time with no zone would read in the zone of the machine drawing the chart.
  const iso = cell.replace(" ", "T");
  const time = Date.parse(
    /T.*(?:Z|[+-]\d{2}:?\d{2})$/.test(iso) || !iso.includes("T") ? iso : `${iso}Z`,
  );
  return Number.isNaN(time) ? undefined : time;
}
/**
 * A gantt's table: a bar per row from its start to its end, two columns of numbers or of dates, and a column of
 * names, when there is one, that groups the bars by color.
 */
export function ganttOf(chart: Drawn) {
  const { headers, rows } = chart.data;
  const named = chart.y ? namedOf(chart) : undefined;
  const cellsOf = (column: string) => rows.flatMap(({ rest }) => rest[column] || []);
  const times = (column: string) =>
    mostly(cellsOf(column), (cell) => readNumber(cell) !== undefined || dated(cell));
  const others = headers.filter((column) => column !== xOf(chart) && !named?.includes(column));
  const span = named ?? others.filter(times);
  // Numbers and dates left out of `y`, such as a duration, are left out of the chart too.
  const names = others.filter((column) => !span.includes(column) && !times(column));
  const [start = "", end = ""] = span;
  const [group] = names;
  // Dates and numbers don't share an axis, so the starts and ends take the kind most of them are.
  const filled = [...cellsOf(start), ...cellsOf(end)];
  const kind = kindOf(filled);
  const scale =
    kind !== "name"
      ? kind
      : filled.filter((cell) => readNumber(cell) !== undefined).length > filled.filter(dated).length
        ? "number"
        : "time";
  const bars = rowsOf(chart, span).map((row, index) => {
    const values = row.cells.map((cell) =>
      scale === "number" ? readNumber(cell) : readDate(cell),
    );
    const [from, to] = values;
    return {
      ...row,
      values,
      reversed: from !== undefined && to !== undefined && to < from,
      ...(group !== undefined && { group: rows[index]?.rest[group] ?? "" }),
    };
  });
  return { named, span, names, start, end, group, scale, rows: bars };
}

function ganttTold(chart: Drawn): Told[] {
  const { named, span, names, start, end, group, scale, rows } = ganttOf(chart);
  const x = code(xOf(chart));
  const has = span.length ? `${some(span.length)}, ${list(span.map(code))}` : "none";
  if (span.length !== 2)
    return [
      [
        "start-and-end",
        named
          ? `\`y\` names a gantt's start and end columns, and it names ${has}. Name two, as in \`y="start, end"\`.`
          : `a gantt draws each row from its start to its end, two columns of numbers or dates, and its table has ${has}. ${span.length > 2 ? 'Name the two with `y`, as in `y="start, end"`. To color the bars by one of the others, such as a shard, write it as names, like `shard 1`.' : "Add a column for where each row starts and one for where it ends."}`,
      ],
    ];
  const told: Told[] = [];
  if (names.length > 1)
    told.push([
      "too-many-groups",
      `a gantt colors its bars by one column of names, and its table has ${list(names.map(code))}. Keep ${code(names[0]!)}, and move the others out of the table.`,
    ]);
  told.push(...missingX(chart).map((sentence): Told => ["missing-x", sentence]));
  for (const [index, row] of rows.entries()) {
    for (const [column, cell] of row.cells.entries())
      if (cell && row.values[column] === undefined)
        told.push([
          "non-numeric-value",
          `row ${index + 1} has ${code(cell)} in ${code(span[column]!)}, which isn't ${scale === "number" ? "a number" : "a date"} like the other starts and ends. Write every start and end as a number, such as \`1.5\` or \`1,200\`, or every one as a date, such as \`2026-04-15\` or \`2026-04-15T09:30\`.`,
        ]);
    const missing = span.filter((_, column) => row.blank[column]);
    if (row.x && missing.length)
      told.push([
        "start-and-end",
        `row ${index + 1} has no ${list(missing.map(code), "or")}, so its bar isn't drawn. Fill ${missing.length > 1 ? "them" : "it"} in; for a milestone, give it the same ${code(end)} as its ${code(start)}.`,
      ]);
    if (row.reversed)
      told.push([
        "end-before-start",
        `row ${index + 1} ends at ${code(row.cells[1]!)}, before it starts at ${code(row.cells[0]!)}. Swap them, or fix the ${code(end)}.`,
      ]);
  }
  // A task may repeat in another group, such as the same step in two runs, but not within its own.
  const repeated = duplicate(rows, (row) => row.x && JSON.stringify([row.x, row.group]));
  if (repeated) {
    const { first, again, row } = repeated;
    told.push([
      "duplicate-x",
      `rows ${first + 1} and ${again + 1} both have ${code(row.x)} in ${x}${group === undefined ? "" : ` and ${code(row.group ?? "")} in ${code(group)}`}. Give each row its own ${x}${group === undefined ? "" : ` within a ${code(group)}`}.`,
    ]);
  }
  return told;
}

// The checks, the annotations, and the drawing each ask for a chart's flows.
const flowsRead = new WeakMap<Drawn, ReturnType<typeof readFlow>>();

/**
 * A sankey's table: a row per flow, from the node in `x` to the node in the next column of names, as wide as the
 * column of numbers `y` names, or the first one. It has no flows when there is nothing it can draw.
 */
export function flowOf(chart: Drawn) {
  let flow = flowsRead.get(chart);
  if (!flow) flowsRead.set(chart, (flow = readFlow(chart)));
  return flow;
}

function readFlow(chart: Drawn) {
  const { headers, rows } = chart.data;
  const x = xOf(chart);
  const named = chart.y ? namedOf(chart) : undefined;
  const numeric = (column: string) =>
    mostly(
      rows.flatMap(({ rest }) => rest[column] || []),
      (cell) => readNumber(cell) !== undefined,
    );
  const others = headers.filter((column) => column !== x);
  const to = others.find((column) => !named?.includes(column) && !numeric(column)) ?? "";
  const [amount = "", ...more] = named ?? others.filter(numeric).slice(0, 1);
  const nodes: string[] = [];
  const flows: { from: number; to: number; value: number }[] = [];
  const told: Told[] = [];
  const flow = { to, amount, nodes, flows, told };
  if (!to || !amount || more.length) {
    told.push([
      "flow-columns",
      named && named.length !== 1
        ? `\`y\` names a sankey's one column of amounts, and it names ${named.length}, ${list(named.map(code))}. Name one, as in \`y="amount"\`.`
        : `a sankey reads three columns, where each flow comes from, where it goes, and how much, as in \`| from | to | amount |\`, and its table has ${list(headers.map(code))}. ${to ? "Add a column of amounts." : "Add a column naming where each flow goes."}`,
    ]);
    return flow;
  }
  const node = (label: string) => {
    if (!nodes.includes(label)) nodes.push(label);
    return nodes.indexOf(label);
  };
  const firstOf = new Map<string, number>();
  for (const [index, { rest }] of rows.entries()) {
    const [source = "", target = "", cell = ""] = [x, to, amount].map((column) => rest[column]);
    const missing = [!source && x, !target && to].filter((column): column is string => !!column);
    const value = readNumber(cell);
    const key = JSON.stringify([source, target]);
    const first = firstOf.get(key);
    const at = `row ${index + 1}`;
    if (missing.length)
      told.push([
        "missing-x",
        `${at} has no ${list(missing.map(code), "or")}. Fill ${missing.length > 1 ? "them" : "it"} in, or remove the row.`,
      ]);
    else if (cell && value === undefined)
      told.push([
        "non-numeric-value",
        `${at} has ${code(cell)} in ${code(amount)}, which isn't a number. Write the number alone, such as \`1200\` or \`1,200\`, and put the unit in the header, such as \`${amount} ($)\`.`,
      ]);
    else if (source === target)
      told.push([
        "invalid-flow",
        `${at} flows from ${code(source)} back into itself, which a sankey can't draw. Point it at another node, or remove the row.`,
      ]);
    else if (value !== undefined && !Number.isFinite(value))
      told.push([
        "invalid-flow",
        `${at} has ${code(cell)} in ${code(amount)}, which is too large to represent as a finite number. Use a smaller unit scale, or remove the row.`,
      ]);
    else if (value === undefined || value <= 0)
      told.push([
        "invalid-flow",
        `${at} flows ${value === undefined ? "nothing" : code(cell)} from ${code(source)} to ${code(target)}, and a flow needs an amount above 0. ${value !== undefined && value < 0 ? `Swap ${code(x)} and ${code(to)} and write the amount without its sign, or remove the row.` : "Fill in the amount, or remove the row."}`,
      ]);
    else if (first !== undefined)
      told.push([
        "duplicate-x",
        `rows ${first + 1} and ${at.slice(4)} both flow from ${code(source)} to ${code(target)}. Add them up into one row.`,
      ]);
    else {
      firstOf.set(key, index);
      flows.push({ from: node(source), to: node(target), value });
    }
  }
  // A sankey runs one way, so a flow back to a node it came from has no column to land in.
  const next = nodes.map((): number[] => []);
  const into = nodes.map(() => 0);
  for (const { from, to } of flows) {
    next[from]!.push(to);
    into[to]!++;
  }
  // Taking away every node nothing flows into, over and over, leaves only loops and what they flow into.
  const clear = [...nodes.keys()].filter((index) => !into[index]);
  for (const from of clear) for (const to of next[from]!) if (!--into[to]!) clear.push(to);
  // The loop told is the first one through the earliest node in the table that is on any.
  const loop = (start: number) => {
    const left = next.map((ends) => ends.values());
    const seen = new Set([start]);
    const path = [start];
    while (path.length) {
      const to = left[path.at(-1)!]!.next().value;
      if (to === undefined) path.pop();
      else if (to === start) return [...path, to];
      else if (!seen.has(to)) {
        seen.add(to);
        path.push(to);
      }
    }
  };
  for (const start of nodes.keys()) {
    const found = into[start] ? loop(start) : undefined;
    if (!found) continue;
    told.push([
      "flow-cycle",
      `its flows run in a loop, ${found.map((index) => code(nodes[index]!)).join(" to ")}, and a sankey only runs one way. Remove one of those rows, or split a node in two, such as \`${nodes[start]} (in)\` and \`${nodes[start]} (out)\`.`,
    ]);
    return { ...flow, flows: [] };
  }
  // A node in the middle passes on what it takes in, so sending out more means a flow into it is missing.
  for (const [index, label] of nodes.entries()) {
    const sum = (key: "from" | "to") =>
      flows.filter((flow) => flow[key] === index).reduce((total, flow) => total + flow.value, 0);
    const [out, into] = [sum("from"), sum("to")];
    if (into > 0 && out > into * (1 + 1e-9))
      told.push([
        "flow-imbalance",
        `${code(label)} sends out ${format(out)} but takes in ${format(into)}. Add the flow into it that's missing, or check the amounts.`,
      ]);
  }
  return flow;
}

/**
 * What a chart's annotations point at: its rows by their x, and the columns `series` names. A gantt has `groups`,
 * since it may repeat a task across them, and its `series` names the group rather than a column.
 */
export function targetsOf(chart: Drawn):
  | {
      type: ChartType;
      x: string;
      points: { x: string; blank: boolean[]; group?: string }[];
      series: string[];
      groups?: { column?: string; names: string[] };
      log?: boolean;
    }
  | undefined {
  const type = typeOf(chart);
  const x = xOf(chart);
  if (type === "sankey") {
    const { to, amount, nodes, flows } = flowOf(chart);
    const points = nodes.map((label) => ({ x: label, blank: [false] }));
    return flows.length
      ? { type, x: `${code(x)} or ${code(to)}`, points, series: [amount] }
      : undefined;
  }
  if (type === "gantt") {
    const { span, group, rows } = ganttOf(chart);
    const points = rows.filter((row) => row.x);
    const names = group === undefined ? [] : [...new Set(points.map((row) => row.group ?? ""))];
    return span.length === 2
      ? { type, x, points, series: span, groups: { column: group, names } }
      : undefined;
  }
  const { log } = logOf(chart);
  return {
    type,
    x,
    points: points(chart),
    series: seriesOf(chart),
    log: log === "y" || log === "both",
  };
}

const AXIS = new Set<ChartType>(["pie", "heatmap", "gantt", "sankey"]);
/** Where one annotation sits: the row it names, or for a `line` the number it crosses the value axis at. */
export function placeOf(
  targets: NonNullable<ReturnType<typeof targetsOf>>,
  mark: Drawn["marks"][number],
): { row?: number; value?: number; told: Told[] } {
  const { type, x, points, series, groups, log } = targets;
  const { at, series: seriesName, value: valueText } = mark;
  const told: Told[] = [];
  if (mark.mark === "line") {
    const value = readNumber(valueText);
    const axis = !AXIS.has(type);
    const extra = [at && "`at`", seriesName && "`series`"].filter(Boolean).join(" and ");
    const line =
      (!axis &&
        `\`mark="line"\` crosses the plot at a number on its value axis, and ${A[type]} has none. Mark a ${type === "pie" ? "slice" : type === "sankey" ? "node" : type === "heatmap" ? "cell" : "bar"} with \`at\` and another mark, such as \`box\`.`) ||
      (!valueText &&
        `\`mark="line"\` needs \`value\`, the number on the value axis it crosses at, such as \`value="200"\`.`) ||
      (value === undefined &&
        `\`value="${valueText}"\` isn't a number. Write the number alone, such as \`200\` or \`1,200\`, in the unit of the chart's numbers.`) ||
      (log &&
        Number(value) <= 0 &&
        `\`value="${valueText}"\` has no place on a log scale. Use a value above 0, or remove \`log\` from the chart.`);
    if (line) told.push(["invalid-line", line]);
    if (axis && extra)
      told.push([
        "invalid-line",
        `a line crosses the whole plot at its \`value\`, so ${extra} ${at && seriesName ? "don't" : "doesn't"} apply. Remove ${at && seriesName ? "them" : "it"}.`,
      ]);
    return { told, value: line ? undefined : value };
  }
  if (valueText)
    told.push([
      "invalid-line",
      `\`value\` places a line across the plot. Add \`mark="line"\`, or remove \`value\` and mark a row with \`at\`.`,
    ]);
  const group = groups?.names.includes(seriesName) ? seriesName : undefined;
  const among = points.flatMap((point, row) =>
    group === undefined || point.group === group ? [{ ...point, row }] : [],
  );
  const matches = among.filter((point) => point.x === at);
  const row = matches[0]?.row;
  const sample = among
    .slice(0, 3)
    .map((point) => code(point.x))
    .join(", ");
  // A sankey's marks name a node, which the table writes in either of two columns.
  const what = type === "sankey" ? `node in ${x}` : code(x);
  if (!at)
    told.push([
      "invalid-at",
      `\`at\` is required: the ${type === "sankey" ? `node it marks, in ${x}` : `${code(x)} of the row it marks`}, one of ${sample}${among.length > 3 ? "…" : ""}.`,
    ]);
  else if (row === undefined)
    told.push([
      "invalid-at",
      `\`at="${at}"\` isn't a ${what} ${group === undefined ? "in the table" : `of the ${code(group)} rows`}. Copy it from the table, such as ${sample}.`,
    ]);
  else if (groups?.column && !seriesName && matches.length > 1)
    told.push([
      "invalid-at",
      `\`at="${at}"\` names a row in ${list(matches.map((point) => code(point.group ?? "")))}. Add \`series\` with the ${code(groups.column)} of the one it marks.`,
    ]);
  if (seriesName && type === "sankey")
    told.push([
      "unknown-series",
      `\`series\` doesn't apply to a sankey, where \`at\` names the node. Leave \`series\` out.`,
    ]);
  else if (seriesName && groups && group === undefined)
    told.push([
      "unknown-series",
      groups.column
        ? `\`series="${seriesName}"\` isn't a ${code(groups.column)} in the table. Use ${list(groups.names.map(code), "or")}, or leave it out.`
        : `\`series\` names the group of the row a gantt annotation marks, and this table has no column of groups. Leave \`series\` out.`,
    ]);
  else if (seriesName && !groups && !series.includes(seriesName))
    told.push([
      "unknown-series",
      `\`series="${seriesName}"\` isn't a column the chart draws. Use ${list(series.map(code), "or")}, or leave it out to mark the whole row.`,
    ]);
  const blank = row === undefined ? undefined : points[row]?.blank;
  const column = groups ? -1 : series.indexOf(seriesName);
  const empty =
    blank &&
    ((groups &&
      blank.some(Boolean) &&
      "a row with no start or no end, so the mark isn't drawn. Fill in both, or mark another row.") ||
      (blank[column] &&
        `an empty ${code(seriesName)} cell, so the mark isn't drawn. Fill in the cell, or mark another row.`) ||
      (!groups &&
        !seriesName &&
        series.every((_, index) => blank[index]) &&
        "a row with no numbers, so the mark isn't drawn. Fill in the row, or mark another one."));
  if (empty) told.push(["marks-empty-cell", `\`at="${at}"\` marks ${empty}`]);
  return { told, row };
}
const marksTold = (chart: Drawn) => {
  const targets = targetsOf(chart);
  return (targets ? chart.marks : []).flatMap((mark, index) =>
    placeOf(targets!, mark).told.map(([kind, fix]): [...Told, (string | number)[]] => [
      kind,
      fix,
      ["marks", index],
    ]),
  );
};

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
        fragments: { data, spec: m.code({ lang: "vega-lite" }), extra: m.richText() },
      },
      rule(
        "spec-with-annotations",
        ({ extra }) =>
          extra.some(isAnnotation) &&
          "annotations mark charts comark-charts lays out, not one drawn from a Vega-Lite spec. Remove them, or draw the note with a `text` or `rule` layer in the spec.",
      ),
      rule(
        "content-dropped",
        ({ extra }) =>
          !extra.every(isAnnotation) &&
          "drops everything inside it but its table and its Vega-Lite spec. Name the chart with `title`, say what to read in it with `description`, and write other text outside the block.",
      ),
      rule("invalid-spec-json", ({ spec }) => {
        const { object, error } = specOf(spec.value);
        return error === undefined
          ? !object &&
              'its Vega-Lite spec must be one JSON object, such as `{"mark": "bar", "encoding": {...}}`.'
          : `its Vega-Lite spec isn't valid JSON (${error}). Fix it, or remove the \`vega-lite\` block to let comark-charts choose the chart.`;
      }),
      rule(
        "empty-table",
        ({ data }) =>
          !data.rows.length &&
          "its table has no rows. Add one row per data point; the spec draws the table.",
      ),
      rule(
        "spec-with-data",
        ({ spec }) =>
          "data" in (specOf(spec.value).object ?? {}) &&
          "its Vega-Lite spec has `data`, but a chart's data is its table, so the table replaces it. Remove `data` from the spec.",
      ),
      rule("unknown-spec-field", ({ spec, data }) => {
        const unknown = unknownFields(spec.value, data.headers);
        return (
          unknown.length > 0 &&
          `its Vega-Lite spec reads ${unknown.length > 1 ? "fields" : "field"} ${known(unknown)}, but its table has ${known(data.headers)}. Use the table's headers as field names.`
        );
      }),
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
        ({ data }) =>
          !data.rows.length && "its table has a header but no rows. Add one row per point.",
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
        if (chart.type === "scatter") return;
        const column = xOf(chart);
        const repeated = duplicate(chart.data.rows, ({ rest }) => rest[column] ?? "");
        if (!repeated) return;
        const { first, again, key } = repeated;
        const x = code(column);
        return `rows ${first + 1} and ${again + 1} both have ${code(key)} in ${x}. Give each row its own ${x}, or add the rows up into one.`;
      }),
      plain(
        "too-many-series",
        (chart) =>
          single(chart) &&
          namedOf(chart).length > 1 &&
          `a ${chart.type} shows one column of numbers, and this one has ${known(namedOf(chart))}. Name one with \`y\`, or use \`type="bar"\`.`,
      ),
      ...TYPED.map(([id, find]) => plain(id, find)),
      plain("waterfall-total", total),
      ...(["unit", "log", "better"] as const).map((prop) =>
        rule(
          `invalid-${prop}`,
          (chart) =>
            (chart.type === "gantt" || chart.type === "sankey") &&
            chart[prop] !== undefined &&
            `${A[chart.type]} prints its own amounts, so \`${prop}\` changes nothing. Remove it, and put the unit in the header, such as \`amount ($)\`.`,
        ),
      ),
      walk((chart) => (chart.type === "gantt" ? ganttTold(chart) : [])),
      walk((chart) => (chart.type === "sankey" ? flowOf(chart).told : [])),
      plain(
        "invalid-better",
        (chart) =>
          chart.better &&
          (typeOf(chart) !== "heatmap"
            ? `\`better\` colors a heatmap's cells from bad to good, and ${A[typeOf(chart)]} has no cells. Remove it, or use \`type="heatmap"\`.`
            : betterOf(chart) === undefined &&
              `\`better="${chart.better}"\` isn't a direction. Use \`better="higher"\` or \`better="lower"\`.`),
      ),
      plain("invalid-log", (chart) => logOf(chart).problems),
      rule(
        "invalid-labels",
        (chart) =>
          chart.labels &&
          !LABELED.has(typeOf(chart)) &&
          `\`labels\` prints each number on its bar, step, dot, or node, and ${A[typeOf(chart)]} has none. Remove it, or use \`type="bar"\`.`,
      ),
      rule("invalid-horizontal", (chart) => {
        const type = typeOf(chart);
        return (
          chart.horizontal &&
          !sideways(type) &&
          (type === "dumbbell" || type === "gantt"
            ? `${A[type]} always runs sideways, so \`horizontal\` changes nothing. Remove it.`
            : `\`horizontal\` turns bars sideways, and ${A[type]} has no bars to turn. Remove it, or use \`type="bar"\`.`)
        );
      }),
      walk(marksTold),
    ),
  ]),
);

/** Whether a chart is one comark-charts lays out and its table was read. */
export const isDrawn = (output: Partial<m.InferOutput<typeof ChartBlock>>): output is Drawn =>
  "marks" in output && output.data !== undefined && output.marks !== undefined;
