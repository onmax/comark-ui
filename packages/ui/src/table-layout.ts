import { defineComarkPlugin, type ElementNode, type Node } from "comark";
import { childrenOf, isElement } from "../../../shared/nodes.ts";
import {
  FOLD_WIDTHS,
  GRID_COLUMNS,
  STACK_COLUMNS,
  STACK_ROWS,
  TABLE_WIDTHS,
  WEIGHTS,
} from "./typeset-constants.ts";

/** A column whose longest cell has this many characters or fewer is short: an id, a link, a status, a date. */
const SHORT = 24;
/** A column whose cells average this many characters or more reads as prose. */
const PROSE = 32;
/** A prose column is measured as if no cell ran past this many characters: a readable line, not one line per cell. */
const MEASURE = 52;
/** Wider than this, in em, a table needs more than a readable column. */
const COLUMN = 46;
/** A column narrower than this, in em, reads a few words a line, so the table stacks its prose before it gets there. */
const READABLE = 9.5;

/** What comark-zoom's thumbnail of an image in a cell is worth, in characters: about 6.5em of its 8rem at most. */
const THUMBNAIL = 12;

// Measure the whole label and its break points together. Keep the spaces between inline elements.
function measure(node: ElementNode) {
  let text = "";
  let chips = 0;
  let images = 0;
  let widest = 0;
  for (const child of childrenOf(node)) {
    if (!Array.isArray(child)) text += child;
    else if (isElement(child)) {
      // A screenshot's notes wait for the zoomed view.
      if (child[0] === "screenshot" && "data-thumbnail" in child[1]) {
        images++;
        continue;
      }
      const inner = measure(child);
      text += inner.text;
      chips += inner.chips;
      images += inner.images;
      widest = Math.max(widest, inner.widest);
    }
  }
  if (node[0] === "img") images = "data-zoom-thumb" in node[1] ? 1 : 0;
  if (node[0] === "chip") chips = 1;
  // A chip's icon and padding take three characters. Images may wrap, so only one counts toward the width.
  const length = text.trim().length + 3 * chips + (images ? THUMBNAIL : 0);
  return { text, chips, images, length, widest: node[0] === "chip" ? length : widest };
}

const rowsOf = (table: ElementNode): ElementNode[] =>
  childrenOf(table)
    .filter(isElement)
    .flatMap((part) => (part[0] === "tr" ? [part] : childrenOf(part).filter(isElement)))
    .filter((row) => row[0] === "tr");
const cellsOf = (row: ElementNode): ElementNode[] =>
  childrenOf(row)
    .filter(isElement)
    .filter((cell) => cell[0] === "td" || cell[0] === "th");
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/**
 * Reads a Markdown table's cells and returns how the typeset lays it out: the table itself, or the table in a `div`
 * that lets it grow. Every mark is a data attribute `typeset-css.ts` styles, so the page needs no script and the
 * author writes nothing.
 *
 * - `data-short` on each body cell of a short column, and on its header when the header is no longer. The cell never
 *   wraps, so `portal #1596` can't break into `#159` and `6`. One with two chips or more, or two images, is
 *   `data-short="chips"`: it may break between them, never inside one.
 * - A table wider than a readable column goes in a `div` with `data-wide` and `data-width`, its own width in em rounded
 *   up to a step, so it grows into the room beside the text like a wide diagram.
 * - When two or more of its columns hold more than short values, the table is a grid (`data-cols`): the short columns
 *   take what their cells need, and the others share the rest by `data-w<column>`, their weight in whole steps.
 * - A table with two or more prose columns also gets `data-stack` (its stacked column count and where its prose
 *   goes), `data-fold` (the width in em below which it stacks), and `data-col` and `data-row` on its cells. Below that
 *   width the narrowest prose column would read a few words a line, so the later prose columns move under the first,
 *   and a row reads as a line with its detail below.
 * - A table with prose that may become a grid states its table roles, since some browsers drop them from a grid. On a
 *   phone it becomes one column per row.
 */
function layoutTable(table: ElementNode): ElementNode {
  if (childrenOf(table).some((part) => isElement(part) && part[0] === "caption")) return table;
  const rows = rowsOf(table).map((row) => ({ row, cells: cellsOf(row) }));
  // Grid placement cannot preserve native occupied slots from spanning cells.
  if (rows.some(({ cells }) => cells.some((cell) => "colspan" in cell[1] || "rowspan" in cell[1])))
    return table;
  const head = rows.find(({ cells }) => cells.every((cell) => cell[0] === "th"));
  const body = rows.filter((row) => row !== head).map(({ cells }) => cells);
  const headers = head?.cells ?? [];
  const count = body.reduce((max, cells) => Math.max(max, cells.length), headers.length);
  if (!body.length || count < 2) return table;

  const columns = Array.from({ length: count }, (_, index) => {
    const cells = body.map((cells) => cells[index]).filter((cell) => cell !== undefined);
    const sizes = cells.map(measure);
    const header = headers[index];
    const own = header ? measure(header).length : 0;
    let longest = 0;
    let tightest = 0;
    let total = 0;
    for (const { length, chips, widest } of sizes) {
      longest = Math.max(longest, length);
      total += length;
      // Where a cell's chips may break apart, the column needs only its widest chip.
      tightest = Math.max(tightest, chips > 1 ? widest : length);
    }
    const short = longest <= SHORT;
    if (short) {
      // A header no longer than its cells, or a word or two, keeps to one line beside them.
      if (header && own <= Math.max(longest, 12)) header[1]["data-short"] = "";
      sizes.forEach(({ chips, images }, at) => {
        cells[at]![1]["data-short"] = chips > 1 || images > 1 ? "chips" : "";
      });
    }
    return {
      short,
      prose: !short && total / Math.max(1, cells.length) >= PROSE,
      longest: Math.max(longest, own),
      demand: total + own + Math.max(longest, own),
      tight: Math.max(tightest, Math.min(own, 12)),
    };
  });

  // About half an em per character, a little more for the short columns' names, numbers, and code, and 2em of padding
  // between columns.
  const width =
    sum(
      columns.map(
        ({ short, longest }) => (short ? longest * 0.55 : Math.min(longest, MEASURE) * 0.5) + 2,
      ),
    ) - 1;
  const prose = columns.flatMap((column, index) => (column.prose ? [index] : []));
  const long = columns.flatMap((column, index) => (column.short ? [] : [index]));
  const wide = width > COLUMN;
  if (!wide && !prose.length) return table;

  const step = TABLE_WIDTHS.find((value) => value >= width) ?? TABLE_WIDTHS.at(-1)!;
  // A page reads data-width as the table's own width (Drop moves its outline aside for one wider than the text), so a
  // table that fits the column is wrapped only for its phone layout, as data-fit.
  const wrapper: ElementNode = [
    "div",
    wide ? { "data-wide": "", "data-width": String(step) } : { "data-fit": "" },
    table,
  ];
  const grid = long.length >= 2 && count <= GRID_COLUMNS;
  if (!grid && !prose.length) return wrapper;
  if (prose.length) wrapper[1]["data-prose"] = "";

  // As a grid, or a column on a phone, some browsers drop the table's semantics, so it states them.
  table[1].role = "table";
  for (const part of childrenOf(table).filter(isElement))
    if (part[0] === "thead" || part[0] === "tbody" || part[0] === "tfoot")
      part[1].role = "rowgroup";
  for (const { row, cells } of rows) {
    row[1].role = "row";
    for (const cell of cells)
      cell[1].role = cell[0] === "td" ? "cell" : row === head?.row ? "columnheader" : "rowheader";
  }
  if (!grid) return wrapper;

  const demands = long.map((index) => columns[index]!.demand);
  const top = Math.max(...demands);
  const weights = demands.map((demand) => Math.max(1, Math.round((WEIGHTS * demand) / top)));
  wrapper[1]["data-cols"] = String(count);
  long.forEach((index, at) => {
    wrapper[1][`data-w${index + 1}`] = String(weights[at]);
  });
  const stacked = count - long.length + 1;
  if (!prose.length || long.length > STACK_ROWS || stacked > STACK_COLUMNS) return wrapper;

  // Side by side, each long column gets its share of what the short ones leave. The table stacks below the width where
  // the narrowest prose column would read only a few words a line.
  const fixed = sum(columns.map((column) => (column.short ? column.tight * 0.55 + 2 : 0)));
  const fold =
    fixed +
    (READABLE * sum(weights)) / Math.min(...prose.map((index) => weights[long.indexOf(index)]!));
  const threshold = FOLD_WIDTHS.reduce((best, value) =>
    Math.abs(value - fold) < Math.abs(best - fold) ? value : best,
  );

  // Stacked, the long columns take one column where the first was, and the others keep their order.
  const first = long[0]!;
  const folded = (index: number) =>
    long.filter((column) => column > first && column < index).length;
  wrapper[1]["data-stack"] = `${stacked}-${first + 1}`;
  wrapper[1]["data-fold"] = String(threshold);
  for (const { cells } of rows)
    cells.forEach((cell, index) => {
      const own = long.indexOf(index);
      cell[1]["data-col"] = String(own > 0 ? first + 1 : index - folded(index) + 1);
      if (own >= 0) cell[1]["data-row"] = String(own + 1);
    });
  return wrapper;
}

// Only the document's own tables get a layout. One inside a list item, a quote, or a cell keeps to its box.
function visit(nodes: Node[]) {
  nodes.forEach((node, index) => {
    if (!isElement(node)) return;
    if (node[0] === "table") nodes[index] = layoutTable(node);
    // comark-comments wraps the document's blocks in one root when a card goes in the margin. Its children start after
    // its tag and attributes.
    else if (node[0] === "comments" || node[0] === "comments-render")
      childrenOf(node).forEach((inner, child) => {
        if (isElement(inner) && inner[0] === "table") node[child + 2] = layoutTable(inner);
      });
  });
}

/** Lays out the document's Markdown tables (see `layoutTable`). The preset turns it on by default. */
export const tableLayout = defineComarkPlugin(() => ({
  name: "comark-ui-table-layout",
  post(state) {
    visit(state.tree.nodes);
  },
}));
