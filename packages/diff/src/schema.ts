import type { ElementNode, Node } from "comark";
import * as m from "markshape";
import { comark } from "markshape/comark";
import { childrenOf, isElement } from "../../../shared/nodes.ts";
import type { Data } from "../../../shared/props.ts";
import { text } from "../../../shared/text.ts";

/** One problem: the comark-linter rule it falls under, and the sentence that names its block and the fix. */
export type Issue = { rule: `comark/diff/${string}`; message: string };

// Only the renderer's `data` and the parent's `props` are unknown while parsing; frontmatter and meta are already here.
const later = (path: string) => /^(?:data|props)(?:\.|$)/.test(path);
// Quotes what an author wrote, so a quote inside it can't blur where the name ends.
const quote = (value: string) => JSON.stringify(value);

// A suggested change is a few lines around the edit; past this it stops being reviewable.
const MAX_DIFF_LINES = 200;

type Code = m.InferOutput<ReturnType<typeof m.code>>;
type Sides = { before: Code; after: Code };
type Checked = Sides & { file?: string; extra: m.Rest };
const isCode = (node: m.Node) => node.type === "code";
const isUnified = (code: Code) => /^(?:diff|patch)$/i.test(code.lang ?? "");
// Agents used to suggesting changes in review comments often paste a unified diff, which this would show as one
// added or removed file and then report the wrong fix. `after` is read only when `before` isn't one, so a lone
// ```diff block is still named.
const unified = (diff: Sides) => isUnified(diff.before) || isUnified(diff.after);
// A newline at the end leaves an empty line after it, which the code block doesn't show either.
const shown = (code: Code) => code.value.replace(/\n$/, "");
const lineCount = (code: Code) => (shown(code) ? shown(code).split("\n").length : 0);
const tooLong = (side: keyof Sides) =>
  m.custom<Sides>(
    (diff) => lineCount(diff[side]) <= MAX_DIFF_LINES,
    (diff) =>
      `the ${side} block has ${lineCount(diff[side])} lines. Keep only the lines around the change, at most ${MAX_DIFF_LINES}.`,
    { id: "too-many-lines" },
  );
const said = (lang = "") => (lang ? `is ${quote(lang)}` : "has no language");
const blockCount = (count: number) =>
  `needs exactly two code blocks, before and after (got ${count}). ${count < 2 ? "Add the missing one; leave it empty for a file that's added or deleted" : "Put the rest in another diff"}.`;
const invalidLine = (line: unknown) =>
  `\`line\` must be the file's line number for the first line, a whole number from 1 (got ${quote(String(line))}).`;
/** The file a diff changes: the `file` prop wins over the first block's own name. */
export const fileOf = (diff: { file?: string; before?: Code }): string =>
  text(diff.file) || text(diff.before?.filename);

/** The shape of a `::diff`: its props, the two code blocks it holds, and what must hold between them. */
export const DiffBlock = m.pipe(
  m.block("diff", {
    description:
      "A change to one file: the old lines in the first code block and the new lines in the second, both in the file's language.",
    props: {
      file: m.optional(m.string()),
      line: m.optional(m.pipe(m.number(), m.integer(), m.minValue(1))),
      label: m.optional(m.string()),
    },
    fragments: { before: m.code(), after: m.code(), extra: m.rest() },
  }),
  m.custom<Checked>(
    ({ extra }) => extra.every(isCode),
    ({ extra }) => {
      const found = extra
        .filter((node) => !isCode(node))
        .map((node) => (node.type === "paragraph" ? "text" : `\`${node.type}\``));
      return `only two code blocks can go inside a diff (found ${[...new Set(found)].join(", ")}). Put explanations above or below it.`;
    },
    { id: "stray-content" },
  ),
  m.custom<Sides>(
    (diff) => !unified(diff),
    "a ```diff block is a unified diff, and `::diff` draws the diff itself. Write the old lines in the first block and the new lines in the second, each in the file's language, like ```ts.",
    { id: "unified-diff" },
  ),
  m.custom<Checked>(
    (diff) => unified(diff) || !diff.extra.some(isCode),
    ({ extra }) => blockCount(2 + extra.filter(isCode).length),
    { id: "block-count" },
  ),
  m.custom<Checked>(
    (diff) => fileOf(diff) !== "",
    ({ before }) =>
      `name the file in the first block (\`\`\`${before.lang || "ts"} [src/a.ts]) or with file="src/a.ts".`,
    { id: "missing-file", path: ["file"] },
  ),
  m.custom<Sides>(
    ({ before, after }) =>
      !before.filename || !after.filename || before.filename === after.filename,
    ({ before, after }) =>
      `the before block names ${quote(before.filename ?? "")} and the after block ${quote(after.filename ?? "")}. A diff shows one file; split the other into its own diff.`,
    { id: "file-mismatch" },
  ),
  m.custom<Sides>(
    (diff) => unified(diff) || (diff.before.lang ?? "") === (diff.after.lang ?? ""),
    ({ before, after }) =>
      `the before block ${said(before.lang)} and the after block ${said(after.lang)}. Give both the same language, like \`\`\`${before.lang || after.lang}.`,
    { id: "language-mismatch" },
  ),
  tooLong("before"),
  tooLong("after"),
  m.custom<Checked>(
    ({ before, after, extra }) => extra.some(isCode) || shown(before) !== shown(after),
    "before and after are the same, so there's no change to show. Edit the after block, or remove the diff.",
    { id: "no-change" },
  ),
);

// Names an author is likely to guess, and what to write instead.
const HINTS = new Map([
  ["title", "Did you mean `label`?"],
  ["filename", "Did you mean `file`?"],
  ["start", "Did you mean `line`?"],
  ["lang", "Set the language on both code blocks, like ```ts."],
  ["language", "Set the language on both code blocks, like ```ts."],
]);
const adapter = comark();

/** A `::diff` node read by its schema: what is valid in `output`, and the rest in `issues`. */
export const parse = (node: ElementNode, data: Data) =>
  m.safeParse(DiffBlock, adapter.from(node, { data: { ...data } }));

// markshape names a block by its heading or `title` and this package by its file, so each sentence is this
// package's own, built from the parts of the issue.
function report(issues: m.Issue[], where: string): Issue[] {
  const found: Issue[] = [];
  const push = (kind: string, sentence: string) =>
    found.push({ rule: `comark/diff/${kind}`, message: `${where}: ${sentence}` });
  const missing = issues.filter((issue) => issue.code === "fragment-missing").length;
  for (const issue of issues) {
    const key = String(issue.path[0]);
    if (issue.rule) push(issue.rule, issue.fix ?? issue.problem);
    else if (issue.code === "fragment-missing") {
      // Both missing blocks are one problem, and a lone ```diff block is told to write two blocks already.
      if (key === "after" && !issues.some(({ rule }) => rule === "unified-diff"))
        push("block-count", blockCount(2 - missing));
    } else if (issue.code === "prop-unknown") {
      const hint =
        HINTS.get(key.toLowerCase()) ??
        (issue.fix?.startsWith("Did you mean") ? issue.fix : undefined);
      push(
        "unknown-prop",
        `\`${key}\` isn't a prop of \`::diff\`.${hint ? ` ${hint}` : ""} Valid props: ${Object.keys(DiffBlock.props).join(", ")}.`,
      );
    } else if (issue.code === "prop-unbound") {
      // A prop bound to data only the renderer has can't be checked while parsing.
      if (!later(String(issue.received)))
        push(
          "undefined-binding",
          `\`:${key}\` points at ${String(issue.received)}, which is undefined. Fix the path or set \`${key}\` directly.`,
        );
    } else if (key === "line") push("invalid-line", invalidLine(issue.received));
    else push("invalid-prop", `\`${key}\`: ${issue.problem} ${issue.fix ?? ""}`.trim());
  }
  return found;
}

/** Every problem in a document's diffs, wherever they sit. */
export function check(nodes: Node[], data: Data): Issue[] {
  const diffs: ReturnType<typeof parse>[] = [];
  const walk = (list: Node[]) => {
    for (const node of list) {
      if (!isElement(node)) continue;
      if (node[0] === "diff") diffs.push(parse(node, data));
      else walk(childrenOf(node));
    }
  };
  walk(nodes);
  // A diff is named by its file, the way a review names a suggestion, and by its position when that's not enough.
  const files = diffs.map(({ output }) => fileOf(output));
  return diffs.flatMap(({ issues }, index) => {
    const file = files[index]!;
    const name =
      file && files.indexOf(file) === files.lastIndexOf(file)
        ? `diff ${quote(file)}`
        : diffs.length === 1
          ? "diff"
          : `diff ${index + 1}${file ? ` (${quote(file)})` : ""}`;
    return report(issues, name);
  });
}
