import type { ComarkParseTokensState, ElementNode, Node } from "comark";
import { defineComarkPlugin } from "comark";
import {
  previewCodeNotes,
  type PreviewCodeNotesState,
} from "../../../shared/preview-code-notes.ts";
import { childrenOf, isElement } from "../../../shared/nodes.ts";
import { hash } from "../../../shared/text.ts";
import { report } from "../../../shared/issues.ts";

export type CodeNotesMeta = {
  /** One readable sentence per problem with a fence's markers or notes. Other plugins add theirs too. */
  issues: string[];
  /** The comark-linter rule of each issue, by its sentence, so the linter reports it under its own code. */
  issueRules: Record<string, string>;
};

type Issue = { rule: `comark/code-notes/${string}`; message: string };

/** The node the numbered list after an annotated fence becomes. Each item starts with its marker, linking back. */
export const NOTES_TAG = "code-notes";

/** What a `code-notes` node carries besides its items: the number of its first note. */
export type CodeNotesAttributes = { start?: number };

/** A fence with markers, as read from its tokens. */
interface Fence {
  name: string;
  code: string;
  /** The note numbers at the end of each line, by line index. */
  markers: Map<number, number[]>;
  notes: boolean;
  order: number;
}

const MARKERS = String.raw`<\d+>(?:\s*<\d+>)*`;
// A comment that holds only markers goes whole; one with words keeps them and loses the markers.
// `(?<!\s)` starts at the first space of a run, so a long run of spaces isn't scanned once per space.
const ALONE = new RegExp(
  String.raw`(?<!\s)\s*(?:(?://|#|--|;|%)\s*(${MARKERS})|(?:/\*|<!--)\s*(${MARKERS})\s*(?:\*/|-->))\s*$`,
);
const LINE_BREAK = /[\r\u2028\u2029]/g;

/** The `<n>` markers that end `line.slice(0, end)`, and where the whitespace before each begins. */
function markerRun(line: string, end: number) {
  const run: { start: number; end: number; gap: number }[] = [];
  let next = end;
  for (const unit of [...line.slice(0, end).matchAll(/<\d+>/g)].reverse()) {
    const start = unit.index;
    const stop = start + unit[0].length;
    if (/\S/.test(line.slice(stop, next))) break;
    run.push({ start, end: stop, gap: start });
    next = start;
  }
  run.reverse();
  // Between two markers the whitespace begins where the one before ends.
  for (const [index, unit] of run.entries())
    unit.gap = index
      ? (run[index - 1]?.end ?? unit.start)
      : line.slice(0, unit.start).trimEnd().length;
  return run;
}

// A line comment with words then markers: where the words end, and the markers.
function afterWords(line: string) {
  // Markers with no space before them have no words to keep.
  const all = markerRun(line, line.trimEnd().length);
  const run = all.filter((unit) => unit.gap > 0 && unit.gap < unit.start);
  if (!run.length) return;
  const breaks = [...line.matchAll(LINE_BREAK)].map((hit) => hit.index);
  const comment = /\/\/|#|--|;|%/g;
  let unit = 0;
  let broken = 0;
  for (let hit = comment.exec(line); hit; hit = comment.exec(line)) {
    comment.lastIndex = hit.index + 1;
    const from = hit.index + hit[0].length;
    // The words are one line, ending in a character that isn't a space, before some marker's space.
    while (run[unit] && run[unit].gap <= from) unit++;
    const after = run[unit];
    if (!after) return;
    while ((breaks[broken] ?? Infinity) < from) broken++;
    if ((breaks[broken] ?? Infinity) >= after.gap - 1)
      return { end: after.gap, markers: line.slice(after.start, all.at(-1)?.end) };
  }
}

// A block comment with words and markers: the line with the markers cut out, and the markers.
function blockWords(line: string) {
  const open = /\/\*|<!--/.exec(line);
  const text = line.trimEnd();
  const close = text.endsWith("*/") ? "*/" : text.endsWith("-->") ? "-->" : "";
  if (!open || !close) return;
  const from = open.index + open[0].length;
  const run = markerRun(line, text.slice(0, -close.length).trimEnd().length);
  const unit = run.find((candidate) => candidate.gap >= from && candidate.gap < candidate.start);
  const lineBreak = line.search(LINE_BREAK);
  if (!unit || (lineBreak !== -1 && lineBreak < unit.gap)) return;
  return {
    code: `${line.slice(0, open.index)}${open[0]}${line.slice(from, unit.gap).trimEnd()} ${close}`,
    markers: line.slice(unit.start, run.at(-1)?.end),
  };
}

const MARKDOWN = new Set(["md", "mdc", "markdown", "comark"]);
const FENCE_ORDER = "data-cn-fence";

const textOf = (node: Node): string =>
  !Array.isArray(node) ? node : isElement(node) ? childrenOf(node).map(textOf).join("") : "";
const numbers = (markers: string) =>
  [...markers.matchAll(/\d+/g)].map(([digits]) => Number(digits));

/** Strips the markers off each line, and says where they were. */
function strip(content: string) {
  const markers = new Map<number, number[]>();
  const lines = content.split("\n").map((line, index) => {
    const alone = ALONE.exec(line);
    if (alone) {
      markers.set(index, numbers(alone[1] ?? alone[2] ?? ""));
      return line.slice(0, alone.index);
    }
    const block = blockWords(line);
    if (block) {
      markers.set(index, numbers(block.markers));
      return block.code;
    }
    const words = afterWords(line);
    if (!words) return line;
    markers.set(index, numbers(words.markers));
    return line.slice(0, words.end);
  });
  return { code: lines.join("\n"), markers };
}

/**
 * Takes the markers out of every fence a numbered list follows, before any plugin's `post`, so Shiki highlights the
 * code without them in any plugin order.
 */
function read(tokens: ComarkParseTokensState["tokens"]) {
  const fences: Fence[] = [];
  let count = 0;
  for (const [index, token] of tokens.entries()) {
    if (token.type !== "fence") continue;
    count++;
    const language = token.info.trim().split(/[\s[{]/, 1)[0] ?? "";
    // Markdown shows other fences, whose markers belong to them.
    if (MARKDOWN.has(language.toLowerCase())) continue;
    const { code, markers } = strip(token.content);
    if (!markers.size) continue;
    const name = `The \`\`\`${language} fence ${count}`;
    const notes = tokens[index + 1]?.type === "ordered_list_open";
    // A fence with no list after it keeps its markers as code; it may show the syntax itself.
    if (notes) token.content = code;
    token.attrSet(FENCE_ORDER, String(count));
    fences.push({
      name,
      code: (notes ? code : token.content).replace(/\n+$/, ""),
      markers,
      notes,
      order: count,
    });
  }
  return fences;
}

const link = (note: number, uid: string, first: boolean): ElementNode => [
  "a",
  {
    class: "cn-marker",
    href: `#${uid}-${note}`,
    ...(first && { id: `${uid}-${note}-ref` }),
    "data-note": String(note),
    "aria-label": `Note ${note}`,
  },
];

// A marker with no note has nowhere to link, so it's drawn without one.
const marker = (note: number, uid: string, first: boolean, known: Set<number>): ElementNode =>
  known.has(note)
    ? link(note, uid, first)
    : ["span", { class: "cn-marker", "data-note": String(note) }];

/** Adds each line's markers to its end, in Shiki's line spans or in the plain code. */
function draw(code: ElementNode, fence: Fence, uid: string, known: Set<number>) {
  const seen = new Set<number>();
  const markersOf = (line: number) =>
    (fence.markers.get(line) ?? []).map((note) => {
      const first = !seen.has(note);
      seen.add(note);
      return marker(note, uid, first, known);
    });
  const children = childrenOf(code);
  const lines = children.filter(
    (child): child is ElementNode => isElement(child) && child[0] === "span",
  );
  if (lines.length) {
    for (const [index, line] of lines.entries()) {
      const end = line.at(-1) === "\n" ? line.length - 1 : line.length;
      line.splice(end, 0, ...markersOf(index));
    }
    return;
  }
  // Line spans, as Shiki writes them, so a Shiki that runs later skips this block instead of reading only its first line.
  const drawn = textOf(code)
    .split("\n")
    .flatMap((line, index): Node[] => [
      ...(index ? ["\n"] : []),
      ["span", { class: "line" }, line, ...markersOf(index)],
    ]);
  code.splice(2, code.length - 2, ...drawn);
}

/** A list's items, with the note number each one holds. */
function itemsOf(list: ElementNode) {
  const start = Number(list[1].start ?? 1) || 1;
  return childrenOf(list)
    .filter((child): child is ElementNode => isElement(child) && child[0] === "li")
    .map((item, index) => ({ item, note: start + index }));
}

function notesOf(list: ElementNode, fence: Fence, uid: string, issues: Issue[]): ElementNode {
  const start = Number(list[1].start ?? 1) || 1;
  const items = itemsOf(list);
  const used = new Set([...fence.markers.values()].flat());
  const known = new Set(items.map(({ note }) => note));
  for (const note of [...used].sort((a, b) => a - b))
    if (!known.has(note))
      issues.push({
        rule: "comark/code-notes/marker-without-note",
        message: `${fence.name}: marker <${note}> has no note, since the list after it ${items.length === 1 ? "has 1 item" : `has ${items.length} items`}. Add its note, or remove the marker.`,
      });
  for (const note of known)
    if (!used.has(note))
      issues.push({
        rule: "comark/code-notes/note-without-marker",
        message: `${fence.name}: note ${note} has no <${note}> marker in the code. Add \`// <${note}>\` at the end of its line, in the language's comment.`,
      });
  return [
    NOTES_TAG,
    start === 1 ? {} : { start },
    ...items.map(({ item, note }): ElementNode => {
      return [
        "li",
        { id: `${uid}-${note}` },
        used.has(note)
          ? [
              "a",
              {
                class: "cn-marker",
                href: `#${uid}-${note}-ref`,
                "data-note": String(note),
                "aria-label": `Back to marker ${note}`,
              },
            ]
          : ["span", { class: "cn-marker", "data-note": String(note) }],
        ["div", {}, ...childrenOf(item)],
      ];
    }),
  ];
}

/**
 * Turns `// <1>` at the end of a line in a fence, in the language's comment, into a numbered marker, and the numbered
 * list right after the fence into its notes, each linked to its marker and back. Markers are stripped before Shiki
 * highlights the code and drawn into its lines after, so put this plugin after Comark's `shiki` in `plugins`.
 * Problems are added to `meta.issues`.
 */
export default defineComarkPlugin<void, CodeNotesMeta>(() => {
  // markdownItPost and post get the same state object, so one parse's fences never mix with another's.
  const parses = new WeakMap<object, Fence[]>();
  return {
    name: "comark-code-notes",
    markdownItPost(state) {
      parses.set(state, read(state.tokens));
    },
    async post(state) {
      const previewState: PreviewCodeNotesState = state;
      await previewState[previewCodeNotes]?.(state);
      const fences = parses.get(state) ?? [];
      const { tree } = state;
      const issues: Issue[] = [];
      const names = (state.options.plugins ?? []).map((plugin) => plugin.name);
      const shikiLater = names.indexOf("shiki") > names.indexOf("comark-code-notes");
      const walk = (nodes: Node[], start: number) => {
        for (let index = start; index < nodes.length; index++) {
          const node = nodes[index];
          if (!node || !isElement(node)) continue;
          if (node[0] !== "pre") {
            // SAFETY: an element node is [tag, attributes, ...children], so its children start at index 2.
            walk(node as Node[], 2);
            continue;
          }
          const order = node[1][FENCE_ORDER];
          delete node[1][FENCE_ORDER];
          const fence = fences.find((candidate) => candidate.order === Number(order));
          if (!fence || !fence.markers.size) continue;
          if (!fence.notes) {
            issues.push({
              rule: "comark/code-notes/missing-notes",
              message: `${fence.name} has markers like \`<1>\` but no numbered list right after it, so they stay in the code. Write the notes as a numbered list right after the fence.`,
            });
            continue;
          }
          const next = nodes.findIndex((child, after) => after > index && isElement(child));
          const list = nodes[next];
          const code = childrenOf(node).find(
            (child): child is ElementNode => isElement(child) && child[0] === "code",
          );
          if (!list || !isElement(list) || list[0] !== "ol" || !code) continue;
          const uid = `cn-${hash(`${fence.name}\n${fence.code}`)}`;
          draw(code, fence, uid, new Set(itemsOf(list).map(({ note }) => note)));
          nodes[next] = notesOf(list, fence, uid, issues);
        }
      };
      walk(tree.nodes, 0);
      if (shikiLater && fences.some((fence) => fence.notes))
        issues.push({
          rule: "comark/code-notes/shiki-order",
          message:
            "Code notes: `shiki` comes after `comark-code-notes` in `plugins`, so the annotated code isn't highlighted. Put the code notes plugin after `shiki`.",
        });
      report(tree.meta, issues);
    },
  };
});
