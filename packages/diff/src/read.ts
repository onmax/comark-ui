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

// Line matching and every word pair share this budget; after it runs out, changes stay whole lines.
export const MAX_CELLS = 4_000_000;
type Budget = { cells: number };

type Step = ["same", number, number] | ["del", number] | ["add", number];

// The longest common subsequence of two lists, as the steps that turn `a` into `b`; a run of changes lists its
// removals before its additions.
function lcs(a: readonly string[], b: readonly string[], budget: Budget): Step[] {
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
  const countA = endA - start;
  const countB = endB - start;
  const cells = countA * countB;
  if (!cells || cells > budget.cells) {
    if (cells > budget.cells) budget.cells = 0;
    for (let i = start; i < endA; i++) steps.push(["del", i]);
    for (let j = start; j < endB; j++) steps.push(["add", j]);
  } else {
    budget.cells -= cells;
    const width = countB + 1;
    // A match is at most min(countA, countB), bounded by sqrt(MAX_CELLS) = 2,000.
    const table = new Uint16Array((countA + 1) * width);
    for (let i = countA - 1; i >= 0; i--)
      for (let j = countB - 1; j >= 0; j--)
        table[i * width + j] =
          a[start + i] === b[start + j]
            ? table[(i + 1) * width + j + 1]! + 1
            : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
    let i = 0;
    let j = 0;
    while (i < countA || j < countB) {
      if (i < countA && j < countB && a[start + i] === b[start + j])
        steps.push(["same", start + i++, start + j++]);
      else if (
        j >= countB ||
        (i < countA && table[(i + 1) * width + j]! >= table[i * width + j + 1]!)
      )
        steps.push(["del", start + i++]);
      else steps.push(["add", start + j++]);
    }
  }
  for (let i = endA, j = endB; i < a.length; i++, j++) steps.push(["same", i, j]);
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

// Words, runs of spaces, and single symbols, so a changed name is marked whole and a changed bracket alone. Each piece
// is made of whole graphemes and a reference is one symbol, so a mark never splits an emoji, an accent from its
// letter, or a reference into the letters of its name.
function words(line: string) {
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
