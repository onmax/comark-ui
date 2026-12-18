import type { ElementNode, Node } from "comark";
import { textContent } from "comark/utils";
import * as m from "markshape";
import { comark, sourceOf } from "markshape/comark";
import { childrenOf, isElement } from "../../../shared/nodes.ts";
import { rule, ruled } from "../../../shared/rules.ts";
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

/** One problem: the comark-linter rule it falls under, and the sentence that names its block and the fix. */
export type Issue = { rule: `comark/diff/${string}`; message: string };

// Only the renderer's `data` and the parent's `props` are unknown while parsing; frontmatter and meta are already here.
const later = (path: string) => /^(?:data|props)(?:\.|$)/.test(path);
// Quotes what an author wrote, so a quote inside it can't blur where the name ends.
const quote = (value: string) => JSON.stringify(value);

// A suggested change is a few lines around the edit; past this it stops being reviewable.
const MAX_DIFF_LINES = 200;

type Code = m.InferOutput<ReturnType<typeof m.code>>;
type Side = { before?: Code; after?: Code };
const languages = ({ before, after }: Side) => [before?.lang ?? "", after?.lang ?? ""] as const;
// Agents used to suggesting changes in review comments often paste a unified diff, which this would show as one
// added or removed file and then report the wrong fix.
const unified = (diff: Side) => languages(diff).some((lang) => /^(?:diff|patch)$/i.test(lang));
const isCode = (node: m.Node) => node.type === "code";
// A newline at the end leaves an empty line after it, which the code block doesn't show either.
const shown = (code?: Code) => code?.value.replace(/\n$/, "") ?? "";
const lineCount = (code?: Code) => (shown(code) ? shown(code).split("\n").length : 0);
const tooLong = (side: "before" | "after") =>
  rule<Side>(
    "too-many-lines",
    (diff) => lineCount(diff[side]) <= MAX_DIFF_LINES,
    (diff) =>
      `the ${side} block has ${lineCount(diff[side])} lines. Keep only the lines around the change, at most ${MAX_DIFF_LINES}.`,
  );
const said = (lang: string) => (lang ? `is ${quote(lang)}` : "has no language");

/**
 * The shape of a `::diff`: its props, the two code blocks it holds, and what must hold between them. Both blocks are
 * optional so the checks still run on a diff with one, which is how a pasted unified diff arrives.
 */
export const DiffBlock = m.pipe(
  m.block("diff", {
    description:
      "A change to one file: the old lines in the first code block and the new lines in the second, both in the file's language.",
    props: {
      file: m.optional(m.string()),
      line: m.optional(m.number()),
      label: m.optional(m.string()),
    },
    fragments: { before: m.optional(m.code()), after: m.optional(m.code()), extra: m.rest() },
  }),
  rule(
    "stray-content",
    ({ extra }) => extra.every(isCode),
    ({ extra }) => {
      const found = extra
        .filter((node) => !isCode(node))
        .map((node) => (node.type === "paragraph" ? "text" : `\`${node.type}\``));
      return `only two code blocks can go inside a diff (found ${[...new Set(found)].join(", ")}). Put explanations above or below it.`;
    },
  ),
  rule(
    "unified-diff",
    (diff) => !unified(diff),
    "a ```diff block is a unified diff, and `::diff` draws the diff itself. Write the old lines in the first block and the new lines in the second, each in the file's language, like ```ts.",
  ),
  rule(
    "block-count",
    (diff) => unified(diff) || (diff.after !== undefined && !diff.extra.some(isCode)),
    ({ before, after, extra }) => {
      const count = [before, after].filter(Boolean).length + extra.filter(isCode).length;
      return `needs exactly two code blocks, before and after (got ${count}). ${count < 2 ? "Add the missing one; leave it empty for a file that's added or deleted" : "Put the rest in another diff"}.`;
    },
  ),
  rule(
    "invalid-line",
    ({ line }) => line === undefined || (Number.isInteger(line) && line >= 1),
    ({ line }) => invalidLine(line),
    { path: ["line"] },
  ),
  rule(
    "missing-file",
    (diff) => !diff.before || fileOf(diff) !== "",
    ({ before }) =>
      `name the file in the first block (\`\`\`${before?.lang || "ts"} [src/a.ts]) or with file="src/a.ts".`,
    { path: ["file"] },
  ),
  rule(
    "file-mismatch",
    ({ before, after }) =>
      !before?.filename || !after?.filename || before.filename === after.filename,
    ({ before, after }) =>
      `the before block names ${quote(before?.filename ?? "")} and the after block ${quote(after?.filename ?? "")}. A diff shows one file; split the other into its own diff.`,
  ),
  rule(
    "language-mismatch",
    (diff) => unified(diff) || !diff.after || languages(diff)[0] === languages(diff)[1],
    (diff) => {
      const [before, after] = languages(diff);
      return `the before block ${said(before)} and the after block ${said(after)}. Give both the same language, like \`\`\`${before || after}.`;
    },
  ),
  tooLong("before"),
  tooLong("after"),
  rule(
    "no-change",
    ({ before, after, extra }) =>
      !before || !after || extra.some(isCode) || shown(before) !== shown(after),
    "before and after are the same, so there's no change to show. Edit the after block, or remove the diff.",
  ),
);
type DiffData = Partial<m.InferOutput<typeof DiffBlock>>;

const invalidLine = (line: unknown) =>
  `\`line\` must be the file's line number for the first line, a whole number from 1 (got ${quote(String(line))}).`;
// The `file` prop wins over the blocks' own names, and the first block's over the second's.
const fileOf = (diff: Side & { file?: string }): string =>
  text(diff.file) || text(diff.before?.filename);

// Names an author is likely to guess, and what to write instead.
const HINTS = new Map([
  ["title", "Did you mean `label`?"],
  ["filename", "Did you mean `file`?"],
  ["start", "Did you mean `line`?"],
  ["lang", "Set the language on both code blocks, like ```ts."],
  ["language", "Set the language on both code blocks, like ```ts."],
]);
const adapter = comark();

interface Parsed {
  diff: DiffData;
  issues: m.Issue[];
  /** The Comark `pre` of each code block, which holds Shiki's lines. */
  pres: ElementNode[];
  /** The props bound to data only the renderer has, which nothing can check while parsing. */
  later: string[];
}

function parse(node: ElementNode, data: Data): Parsed {
  const block = adapter.from(node, { data: { ...data } });
  const unbound = Object.entries(block.unbound ?? {});
  const result = m.safeParse(DiffBlock, {
    ...block,
    unbound: Object.fromEntries(unbound.filter(([, path]) => !later(path))),
  });
  return {
    diff: result.output,
    issues: result.issues,
    pres: block.children.filter(isCode).flatMap((code) => {
      const pre = sourceOf(code);
      return pre && isElement(pre) ? [pre] : [];
    }),
    later: unbound.flatMap(([key, path]) => (later(path) ? [key] : [])),
  };
}

// markshape names a block by its heading or `title` and this package by its file, so each sentence is this
// package's own, built from the parts of the issue.
function report({ issues, later }: Parsed, where: string): Issue[] {
  const found: Issue[] = [];
  const push = (kind: string, sentence: string) =>
    found.push({ rule: `comark/diff/${kind}`, message: `${where}: ${sentence}` });
  for (const issue of issues) {
    const key = String(issue.path[0]);
    if (issue.code === "custom") {
      const [kind, sentence] = ruled(issue);
      if (kind !== "missing-file" || !later.includes("file")) push(kind, sentence);
    } else if (issue.code === "prop-unknown") {
      const hint =
        HINTS.get(key.toLowerCase()) ??
        (issue.fix?.startsWith("Did you mean") ? issue.fix : undefined);
      push(
        "unknown-prop",
        `\`${key}\` isn't a prop of \`::diff\`.${hint ? ` ${hint}` : ""} Valid props: ${Object.keys(DiffBlock.props).join(", ")}.`,
      );
    } else if (issue.code === "prop-unbound")
      push(
        "undefined-binding",
        `\`:${key}\` points at ${String(issue.received)}, which is undefined. Fix the path or set \`${key}\` directly.`,
      );
    else if (key === "line") push("invalid-line", invalidLine(issue.received));
    else push("invalid-prop", `\`${key}\`: ${issue.problem} ${issue.fix ?? ""}`.trim());
  }
  return found;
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
    const table = new Uint32Array((countA + 1) * width);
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
export function pair(before: DiffRow, after: DiffRow, budget: Budget) {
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
/** Reads a `::diff` node: two fenced code blocks, before and after, as the rows of a suggested change. */
export function readDiff(node: ElementNode, data: Data): Diff {
  const { diff, pres } = parse(node, data);
  const [first, second] = pres;
  const old = first ? lines(first) : [];
  const next = second ? lines(second) : [];
  const { line } = diff;
  const whole = line !== undefined && Number.isInteger(line) && line >= 1 ? line : undefined;
  const budget: Budget = { cells: MAX_CELLS };
  const steps = lcs(old.map(lineText), next.map(lineText), budget);
  const rows: DiffRow[] = [];
  const at = (n: number) => (whole === undefined ? undefined : whole + n);
  const litBefore = new Set(diff.before?.highlights);
  const litAfter = new Set(diff.after?.highlights);
  let removed: DiffRow[] = [];
  let added: DiffRow[] = [];
  const flush = () => {
    for (let k = 0; k < Math.min(removed.length, added.length); k++)
      pair(removed[k]!, added[k]!, budget);
    rows.push(...removed, ...added);
    removed = [];
    added = [];
  };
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
      flush();
      rows.push({
        kind: "same",
        old: at(step[1]),
        new: at(step[2]),
        nodes: old[step[1]]!,
        highlight: litBefore.has(step[1] + 1) || litAfter.has(step[2] + 1),
      });
    }
  }
  flush();
  const code = first?.[1] ?? {};
  return {
    file: fileOf(diff),
    label: text(diff.label) || undefined,
    line: whole,
    rows,
    code: { class: text(code.class) || undefined, style: text(code.style) || undefined },
  };
}
/** Every problem in a document's diffs, wherever they sit. */
export function check(nodes: Node[], data: Data): Issue[] {
  const diffs: Parsed[] = [];
  const walk = (list: Node[]) => {
    for (const node of list) {
      if (!isElement(node)) continue;
      if (node[0] === "diff") diffs.push(parse(node, data));
      else walk(childrenOf(node));
    }
  };
  walk(nodes);
  // A diff is named by its file, the way a review names a suggestion, and by its position when that's not enough.
  const files = diffs.map(({ diff }) => fileOf(diff));
  return diffs.flatMap((parsed, index) => {
    const file = files[index]!;
    const name =
      file && files.indexOf(file) === files.lastIndexOf(file)
        ? `diff ${quote(file)}`
        : diffs.length === 1
          ? "diff"
          : `diff ${index + 1}${file ? ` (${quote(file)})` : ""}`;
    return report(parsed, name);
  });
}
