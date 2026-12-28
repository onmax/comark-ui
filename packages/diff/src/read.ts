import type { ElementNode, Node } from "comark";
import { textContent } from "comark/utils";
import * as m from "markshape";
import { fileOf, parse } from "./schema.ts";
import { childrenOf, isElement } from "../../../shared/nodes.ts";
import { text } from "../../../shared/text.ts";
import type { Data } from "../../../shared/props.ts";

export interface DiffRow {
  kind: "same" | "del" | "add";
  /** Line numbers in the file before and after, when the diff sets `line`. */
  old?: number;
  new?: number;
  /** The line's content: Shiki's token spans when the code is highlighted, with changed words in `del` or `ins`. */
  nodes: Node[];
  /** Whether its block highlights the line, as in ```ts {2}. */
  highlight: boolean;
}

export interface Diff {
  file: string;
  label?: string;
  line?: number;
  rows: DiffRow[];
  /** The first code block's `class` and `style`, which carry Shiki's theme. */
  code: { class?: string; style?: string };
}

// Line matching and every word pair share this budget, spent on each pair of lines or words they compare; after it runs
// out, changes stay whole lines.
export const MAX_CELLS = 4_000_000;
type Budget = { cells: number };

type Step = ["same", number, number] | ["del", number] | ["add", number];

// How far back `d` edits reach from the ends of both lists: for each diagonal `k` from `lo` to `hi`, in steps of two,
// `reach[(k - from) / 2]` items of `a` and `k` fewer of `b`.
type Layer = { from: number; lo: number; hi: number; reach: Uint16Array | Uint32Array };

// Myers' algorithm, from the ends of `a` and `b` to their starts: one layer per edit until one covers both lists, so
// the work grows with the size of the change, not of the lists. A layer never compares the same pair of items as
// another, so the work stays under one table of every pair. Without a match, or the budget for one, it returns nothing.
function search(a: readonly string[], b: readonly string[], budget: Budget): Layer[] | undefined {
  const countA = a.length;
  const countB = b.length;
  // Each item as a number, since comparing long lines that differ late is slow.
  const ids = new Map<string, number>();
  const idsA = a.map((item) => ids.get(item) ?? (ids.set(item, ids.size), ids.size - 1));
  const idsB = b.map((item) => ids.get(item) ?? -1);
  const onlyB = idsB.filter((id) => id < 0).length;
  const cells = countA * countB;
  // Nothing in common, or in a large change too little for its fewest possible edits to fit the budget.
  const edits = countA - countB + 2 * onlyB;
  if (onlyB === countB || (cells > budget.cells && edits > Math.sqrt(2 * budget.cells))) {
    budget.cells = Math.max(0, budget.cells - cells);
    return;
  }
  const Reach = countA > 0xffff ? Uint32Array : Uint16Array;
  const layers: Layer[] = [];
  let work = 0;
  let from = 0;
  let to = 0;
  for (;;) {
    const before = layers.at(-1);
    const layer: Layer = { from, lo: from, hi: to, reach: new Reach((to - from) / 2 + 1) };
    layers.push(layer);
    for (let k = from; k <= to; k += 2) {
      let x = 0;
      if (before) {
        const at = (k - 1 - before.from) / 2;
        if (k > before.lo) x = before.reach[at]! + 1;
        if (k < before.hi) x = Math.max(x, before.reach[at + 1]!);
      }
      const start = x;
      while (x < countA && x - k < countB && idsA[countA - 1 - x] === idsB[countB - 1 - x + k]) x++;
      layer.reach[(k - from) / 2] = x;
      work += x - start + 1;
      if (work > budget.cells) {
        budget.cells = 0;
        return;
      }
      // At the start of `b` the diagonals below only lead to longer edits, and at the start of `a` those above do.
      if (x - k === countB) layer.lo = k;
      if (x === countA) {
        layer.hi = k;
        break;
      }
    }
    const { lo, hi, reach } = layer;
    const pastB = reach[(lo - from) / 2]! - lo === countB;
    const pastA = reach[(hi - from) / 2]! === countA;
    if (pastA && pastB && lo === hi) break;
    from = pastB ? lo + 1 : lo - 1;
    to = pastA ? hi - 1 : hi + 1;
  }
  budget.cells -= work;
  return layers;
}

// The longest common subsequence of two lists, as the steps that turn `a` into `b`; a run of changes lists its
// removals before its additions.
export function lcs(a: readonly string[], b: readonly string[], budget: Budget): Step[] {
  const steps: Step[] = [];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    steps.push(["same", start, start]);
    start++;
  }
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const layers =
    endA > start && endB > start
      ? search(a.slice(start, endA), b.slice(start, endB), budget)
      : undefined;
  let i = start;
  let j = start;
  // Each edit goes one layer down. A removal goes first when what follows it is as short as after an addition.
  for (let edits = (layers?.length ?? 0) - 1; edits > 0; edits--) {
    while (i < endA && j < endB && a[i] === b[j]) steps.push(["same", i++, j++]);
    const { from, lo, hi, reach } = layers![edits - 1]!;
    const left = endA - i - 1;
    const k = left - (endB - j);
    if (left >= 0 && k >= lo && k <= hi && reach[(k - from) / 2]! >= left) steps.push(["del", i++]);
    else steps.push(["add", j++]);
  }
  if (layers) while (i < endA) steps.push(["same", i++, j++]);
  while (i < endA) steps.push(["del", i++]);
  while (j < endB) steps.push(["add", j++]);
  while (i < a.length) steps.push(["same", i++, j++]);
  return steps;
}

export const lineText = (nodes: Node[]) => textContent(["span", {}, ...nodes]);

// Shiki wraps each line in a `span.line` and puts a newline between them; plain code is one string. Both come out as
// one list of nodes per line.
export function lines(pre: ElementNode): Node[][] {
  const code = childrenOf(pre).find(isElement);
  const result: Node[][] = [[]];
  const add = (nodes: Node[]) => {
    for (const node of nodes) {
      if (!Array.isArray(node)) {
        const [first, ...rest] = node.split("\n");
        if (first) result.at(-1)!.push(first);
        for (const part of rest) result.push(part ? [part] : []);
      } else if (
        isElement(node) &&
        node[0] === "span" &&
        /(?:^|\s)line(?:\s|$)/.test(text(node[1].class))
      )
        add(childrenOf(node));
      else if (isElement(node)) result.at(-1)!.push(node);
    }
  };
  add(code && code[0] === "code" ? childrenOf(code) : childrenOf(pre));
  // A newline at the end leaves an empty line after it, which the code block doesn't show either.
  if (result.length > 1 && !lineText(result.at(-1)!)) result.pop();
  // An empty fence still parses as one empty line.
  return result.length === 1 && !lineText(result[0]!) ? [] : result;
}

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });
// Comark prints a `&` in text as it is, so `&lt;` in code reaches the browser as a character reference.
const REFERENCE = /(&(?:[a-z][\da-z]*|#\d+|#x[\da-f]+);)/i;
// The same pieces in ASCII, where a grapheme is one character, so most code skips the slower segmenter.
const ASCII_WORDS = new RegExp(`${REFERENCE.source}|\\w+|\\s+|[^\\w\\s]`, "gi");

// Words, runs of spaces, and single symbols, so a changed name is marked whole and a changed bracket alone. Each piece
// is made of whole graphemes and a reference is one symbol, so a mark never splits an emoji, an accent from its
// letter, or a reference into the letters of its name.
export function words(line: string): string[] {
  // oxlint-disable-next-line no-control-regex
  if (!/[^\x00-\x7f]/.test(line)) return line.match(ASCII_WORDS) ?? [];
  const tokens: string[] = [];
  let last = "";
  for (const [index, part] of line.split(REFERENCE).entries()) {
    if (index % 2) {
      tokens.push(part);
      last = "";
      continue;
    }
    for (const { segment } of graphemes.segment(part)) {
      const kind = /^[\p{L}\p{N}_]/u.test(segment) ? "word" : /^\s/u.test(segment) ? "space" : "";
      if (kind && kind === last) tokens[tokens.length - 1] += segment;
      else tokens.push(segment);
      last = kind;
    }
  }
  return tokens;
}

// The character ranges of a line that the other line doesn't share, joined across the spaces between them.
function changed(steps: Step[], tokens: string[], side: "del" | "add") {
  const ranges: [number, number][] = [];
  let at = 0;
  // Whether only spaces lie between `at` and the end of the last range.
  let joined = false;
  for (const step of steps) {
    if (step[0] !== "same" && step[0] !== side) continue;
    const token = tokens[step[0] === "same" && side === "add" ? step[2] : step[1]]!;
    if (step[0] === side) {
      const last = ranges.at(-1);
      if (last && joined) last[1] = at + token.length;
      else ranges.push([at, at + token.length]);
      joined = true;
    } else joined &&= !token.trim();
    at += token.length;
  }
  return ranges;
}

// Cuts the line's nodes at the ranges and wraps what falls inside in `tag`, inside Shiki's token spans so the colors stay.
function cut(nodes: Node[], ranges: [number, number][], tag: "del" | "ins", start = 0): Node[] {
  const result: Node[] = [];
  let at = start;
  for (const node of nodes) {
    const length = !Array.isArray(node)
      ? node.length
      : isElement(node)
        ? lineText([node]).length
        : 0;
    const inside = ranges.filter(([from, to]) => from < at + length && to > at);
    if (!inside.length) result.push(node);
    else if (!Array.isArray(node)) {
      let cursor = 0;
      for (const [from, to] of inside) {
        const a = Math.max(from - at, 0);
        const b = Math.min(to - at, length);
        if (a > cursor) result.push(node.slice(cursor, a));
        result.push([tag, {}, node.slice(a, b)]);
        cursor = b;
      }
      if (cursor < length) result.push(node.slice(cursor));
    } else if (isElement(node))
      result.push([node[0], node[1], ...cut(childrenOf(node), ranges, tag, at)]);
    else result.push(node);
    at += length;
  }
  return result;
}

// Marks the words that changed between a removed line and the added line paired with it, unless they share too
// little for the marks to help: then the whole line is the change.
function pair(before: DiffRow, after: DiffRow, budget: Budget) {
  if (!budget.cells) return;
  const a = words(lineText(before.nodes));
  const b = words(lineText(after.nodes));
  const steps = lcs(a, b, budget);
  if (!budget.cells) return;
  let shared = 0;
  for (const step of steps) if (step[0] === "same") shared += a[step[1]]!.length;
  const total = a.join("").length + b.join("").length;
  if (!total || (2 * shared) / total < 0.5) return;
  const removed = changed(steps, a, "del");
  const added = changed(steps, b, "add");
  if (removed.length) before.nodes = cut(before.nodes, removed, "del");
  if (added.length) after.nodes = cut(after.nodes, added, "ins");
}

export function appendChanges<Row, Line extends Row & DiffRow>(
  rows: Row[],
  removed: Line[],
  added: Line[],
  budget: Budget,
) {
  for (let k = 0; k < Math.min(removed.length, added.length); k++)
    pair(removed[k]!, added[k]!, budget);
  // A large change can have more lines than the engine allows arguments to push().
  for (const row of removed) rows.push(row);
  for (const row of added) rows.push(row);
  removed.length = added.length = 0;
}

/** Reads a `::diff` node: two fenced code blocks, before and after, as the rows of a suggested change. */
export function readDiff(node: ElementNode, data: Data): Diff {
  const { output: diff } = parse(node, data);
  // The Comark `pre` of each code block, which holds Shiki's lines.
  const [first, second] = (["before", "after"] as const).map((side) =>
    m.nodesOf(diff, side).find(isElement),
  );
  const old = first ? lines(first) : [];
  const next = second ? lines(second) : [];
  const { line } = diff;
  const budget: Budget = { cells: MAX_CELLS };
  const steps = lcs(old.map(lineText), next.map(lineText), budget);
  const rows: DiffRow[] = [];
  const at = (n: number) => (line === undefined ? undefined : line + n);
  const litBefore = new Set(diff.before?.highlights);
  const litAfter = new Set(diff.after?.highlights);
  const removed: DiffRow[] = [];
  const added: DiffRow[] = [];
  for (const step of steps) {
    if (step[0] === "del")
      removed.push({
        kind: "del",
        old: at(step[1]),
        nodes: old[step[1]]!,
        highlight: litBefore.has(step[1] + 1),
      });
    else if (step[0] === "add")
      added.push({
        kind: "add",
        new: at(step[1]),
        nodes: next[step[1]]!,
        highlight: litAfter.has(step[1] + 1),
      });
    else {
      appendChanges(rows, removed, added, budget);
      rows.push({
        kind: "same",
        old: at(step[1]),
        new: at(step[2]),
        nodes: old[step[1]]!,
        highlight: litBefore.has(step[1] + 1) || litAfter.has(step[2] + 1),
      });
    }
  }
  appendChanges(rows, removed, added, budget);
  const code = first?.[1] ?? {};
  return {
    file: fileOf(diff),
    label: text(diff.label) || undefined,
    line,
    rows,
    code: { class: text(code.class) || undefined, style: text(code.style) || undefined },
  };
}
