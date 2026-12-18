import type { ElementNode, Node } from "comark";
import { textContent } from "comark/utils";
import * as m from "markshape";
import { comark, sourceOf } from "markshape/comark";
import type { Mark } from "./marks.ts";
import { pixels, place } from "./place.ts";
import {
  AnnotationBlock,
  type BlockName,
  CompareBlock,
  HINTS,
  MarkBlock,
  type Mode,
  NATIVE,
  point,
  quote,
  ScreenshotBlock,
  SENTENCES,
  type Side,
  SIDES,
  sizeOf,
} from "./schema.ts";
import { childrenOf, isElement } from "../../../shared/nodes.ts";
import { type Data, propsOf } from "../../../shared/props.ts";
import { text } from "../../../shared/text.ts";

export { MODES, PALETTE } from "./schema.ts";
export type { Mode, Side } from "./schema.ts";

export interface Annotation {
  /** Links the mark to its note; unique within a screenshot or compare. */
  n: number;
  /** The number shown on the stamp. Side notes have none: their arrow links them. */
  number?: number;
  x: number;
  y: number;
  w: number;
  h: number;
  mark: Mark;
  color?: string;
  /** Pull the note out beside, above, or below the image, joined to the mark by an arrow. */
  side?: Side;
  /** Where a side note sits along its margin, as a percentage of the image: across for top and bottom, down for left and right. */
  at?: number;
  /** The point the arrow lands on, as percentages of the image. Without it the arrow meets the mark's edge. */
  to?: { x: number; y: number };
  note: Node[];
}

export interface Screenshot {
  /** The author's id, such as `fig-login`, which links and comark-xref references point at. */
  id?: string;
  src: string;
  /** The color of every mark that doesn't set its own. */
  ink?: string;
  alt: string;
  title?: string;
  href?: string;
  /** The image's height over its width, from `viewport`, which places the stamps. */
  aspect?: number;
  /** The capture size in pixels, from `viewport`. */
  viewport?: { width: number; height: number };
  annotations: Annotation[];
  caption: Node[];
}

export interface Compare {
  /** The author's id, which links and comark-xref references point at. */
  id?: string;
  title?: string;
  ink?: string;
  mode: Mode;
  shots: Screenshot[];
}

/** One problem: the comark-linter rule it falls under, and the sentence that names its block and the fix. */
export type Issue = { rule: `comark/annotate/${string}`; message: string };

// Prefixes each problem with the block it's in, keeping its rule.
const within = (where: string, problems: Issue[]): Issue[] =>
  problems.map(({ rule, message }) => ({ rule, message: `${where}: ${message}` }));

// What `check` calls each screenshot and compare in its messages. The renderer reports nothing, so it needs no names.
type Names = Map<ElementNode, string>;

// Only the renderer's `data` and the parent's `props` are unknown while parsing; frontmatter and meta are already here.
const later = (path: string) => /^(?:data|props)(?:\.|$)/.test(path);
// Notes on one side closer than this would likely overlap: % of the image height for left and right, of its
// width for top and bottom. A heuristic, since the text itself can't be measured.
const SIDE_GAP = { left: 12, right: 12, top: 25, bottom: 25 };
// styles.ts links marks and notes for this many annotations per screenshot or compare.
const MAX_LINKED = 40;

const adapter = comark();
const parse = <S extends m.BlockSchema>(schema: S, node: ElementNode, data: Data) =>
  m.safeParse(schema, adapter.from(node, { data: { ...data } }));

// The issues of the nested block at `index` of `key`, with their paths starting in it, or without `index` the
// issues of the block itself.
const issuesOf = (issues: m.Issue[], key: string, index?: number): m.Issue[] =>
  index === undefined
    ? issues.filter(({ path }) => path[0] !== key || typeof path[1] !== "number")
    : issues.flatMap((issue) =>
        issue.path[0] === key && issue.path[1] === index
          ? [{ ...issue, path: issue.path.slice(2) }]
          : [],
      );
// The Comark elements of the nested blocks a fragment claimed.
const blocksOf = (nodes: m.Nodes): ElementNode[] =>
  nodes.flatMap((node) => {
    const source = sourceOf(node);
    return isElement(source) ? [source] : [];
  });

// markshape names a block by its heading or `title` and this package by its image and place, so each sentence is
// this package's own, built from the parts of the issue. Unknown props and broken bindings come first.
function report(name: BlockName, schema: m.BlockSchema, issues: m.Issue[]): Issue[] {
  const first: Issue[] = [];
  const rest: Issue[] = [];
  const stray: string[] = [];
  const valid = Object.keys(schema.props);
  const unknown = (key: string, near?: string) => {
    const hint = Object.hasOwn(HINTS[name], key.toLowerCase())
      ? HINTS[name][key.toLowerCase()]
      : near?.startsWith("Did you mean")
        ? near
        : "";
    first.push({
      rule: "comark/annotate/unknown-prop",
      message: `\`${key}\` isn't a prop of \`::${name}\`.${hint ? ` ${hint}` : ""} Valid props: ${valid.join(", ")}.`,
    });
  };
  for (const issue of issues) {
    const key = String(issue.path[0]);
    if (issue.code === "prop-unknown") unknown(key, issue.fix);
    else if (issue.code === "prop-unbound") {
      // A prop bound to data only the renderer has can't be checked while parsing.
      if (later(String(issue.received))) continue;
      if (valid.includes(key))
        first.push({
          rule: "comark/annotate/undefined-binding",
          message: `\`:${key}\` points at ${String(issue.received)}, which is undefined. Fix the path or set \`${key}\` directly.`,
        });
      else if (!NATIVE.test(key)) stray.push(key);
    } else if (issue.rule)
      rest.push({ rule: `comark/annotate/${issue.rule}`, message: issue.fix ?? "" });
    else if (Object.hasOwn(SENTENCES, key)) {
      const [kind, sentence] = SENTENCES[key]!;
      rest.push({ rule: `comark/annotate/${kind}`, message: sentence(issue.received) });
    }
  }
  for (const key of stray) unknown(key);
  return [...first, ...rest];
}

/** Reads a `::screenshot` node. Problems go to `issues`; rendering never throws. */
export function readScreenshot(
  node: ElementNode,
  issues: Issue[],
  data: Data,
  names: Names = new Map(),
): Screenshot {
  const { output, issues: found } = parse(ScreenshotBlock, node, data);
  return screenshot(node, output, found, issues, data, names, { n: 1, number: 1 });
}

// Builds a screenshot from what its schema read, counting its annotations on from `start`.
function screenshot(
  node: ElementNode,
  output: Partial<m.InferOutput<typeof ScreenshotBlock>>,
  found: m.Issue[],
  issues: Issue[],
  data: Data,
  names: Names,
  start: { n: number; number: number; sides?: readonly Side[]; ink?: string },
): Screenshot {
  let number = start.number;
  const where = names.get(node) ?? "screenshot";
  const { src = "", alt = "", title, href, ink = start.ink } = output;
  const viewport = sizeOf(output.viewport);
  const aspect = viewport && viewport.height / viewport.width;
  // markshape leaves out a bound `src` or `href` that Comark drops as unsafe, such as javascript:, and says nothing.
  const unsafe = ["src", "href"].filter((key) => {
    const bound = `:${key}`;
    return (
      Object.hasOwn(node[1], bound) &&
      !Object.hasOwn(propsOf([node[0], { [bound]: node[1][bound] }], data), key)
    );
  });
  const own = issuesOf(found, "annotations").filter(
    ({ path }) => !unsafe.includes(String(path[0])),
  );
  issues.push(
    ...within(where, [
      ...unsafe.map((key): Issue => ({
        rule: "comark/annotate/unsafe-bound-url",
        message: `\`:${key}\` resolves to an unsafe URL, so it's left out. Use an http:// or https:// URL${key === "src" ? " or a path to the image file" : ""}.`,
      })),
      ...report("screenshot", ScreenshotBlock, own),
    ]),
  );
  // markshape gives loose text back inside the paragraph Comark unwrapped, so the notes and the caption the renderer
  // draws are Comark's own children.
  const blocks = blocksOf(m.nodesOf(output, "annotations"));
  const annotations = (output.annotations ?? []).map((item, index): Annotation => {
    // A nested block that has an issue is kept without the props it couldn't read, which its type doesn't say.
    const box: Partial<typeof item> = item;
    const { x = 0, y = 0, w = 0, h = 0, mark = "box", color = ink, at, to } = box;
    const side = item.side && (start.sides ?? SIDES).includes(item.side) ? item.side : undefined;
    const stamp = side ? undefined : number++;
    const label = `${where}, annotation ${index + 1}${side ? ` (${side} note)` : stamp === index + 1 ? "" : ` (stamp ${stamp})`}`;
    issues.push(
      ...within(
        label,
        report("annotation", AnnotationBlock, issuesOf(found, "annotations", index)),
      ),
    );
    const n = start.n + index;
    if (n === MAX_LINKED + 1)
      issues.push({
        rule: "comark/annotate/too-many-annotations",
        message: `${where}: more than ${MAX_LINKED} annotations in one screenshot or compare. Hovering stops linking marks to notes after ${MAX_LINKED}; split it into several screenshots.`,
      });
    return {
      n,
      number: stamp,
      x,
      y,
      w,
      h,
      mark,
      color,
      side,
      at,
      to: point(to),
      note: childrenOf(blocks[index]!),
    };
  });
  // Where notes and numbers land is a matter of drawing, so no schema says it.
  for (const side of SIDES) {
    const centers = annotations
      .flatMap((annotation, index) =>
        annotation.side === side ? [{ index: index + 1, at: noteAt(annotation, aspect) }] : [],
      )
      .sort((a, b) => a.at - b.at);
    for (let i = 1; i < centers.length; i++)
      if (centers[i]!.at - centers[i - 1]!.at < SIDE_GAP[side])
        issues.push({
          rule: "comark/annotate/side-notes-overlap",
          message: `${where}: the ${side} notes for annotations ${centers[i - 1]!.index} and ${centers[i]!.index} would overlap. Move one along with \`at\`, to another side, or under the image.`,
        });
  }
  for (const [a, b] of place(annotations, aspect).clashes)
    issues.push({
      rule: "comark/annotate/numbers-overlap",
      message: `${where}: the numbers of annotations ${a} and ${b} overlap at every corner of their marks. Leave room between the marks, or merge them into one annotation.`,
    });
  return {
    id: text(node[1].id) || undefined,
    src: src.trim(),
    alt: alt.trim(),
    title: title?.trim() || undefined,
    href,
    ink,
    aspect,
    viewport,
    annotations,
    caption: childrenOf(node).filter((child) => !isElement(child) || child[0] !== "annotation"),
  };
}

type Fit = Pick<Annotation, "x" | "y" | "w" | "h" | "mark" | "side" | "at">;

/**
 * The edge a bracket stands on. A box at least twice as long one way as the other gets it along its long side, so a
 * column of rows gets a bracket down its side even when its note sits above or below. Of those two edges it takes the
 * one facing the note, else the one nearer the note's `at`, else the left or top one. A squarer box faces its note.
 */
export function bracketEdge(annotation: Fit, aspect?: number): Side {
  const { w, h } = pixels(annotation, aspect);
  const { x, y, side, at } = annotation;
  if (h >= 2 * w)
    return side === "left" || side === "right"
      ? side
      : at !== undefined && at > x + annotation.w / 2
        ? "right"
        : "left";
  if (w >= 2 * h)
    return side === "top" || side === "bottom"
      ? side
      : at !== undefined && at > y + annotation.h / 2
        ? "bottom"
        : "top";
  return side ?? "left";
}

/**
 * Where the arrow of a side note lands: its \`to\` point, or else the middle of the mark's edge that faces the note. A
 * bracket on another edge takes the arrow at its end on the note's side.
 */
export function target(annotation: Fit & Pick<Annotation, "to">, aspect?: number) {
  if (annotation.to) return annotation.to;
  const { x, y, w, h, side } = annotation;
  const edge = annotation.mark === "bracket" ? bracketEdge(annotation, aspect) : side;
  if (side === "left" || side === "right") {
    const along = edge === side ? y + h / 2 : edge === "top" ? y : y + h;
    return { x: side === "left" ? x : x + w, y: along };
  }
  const along = edge === side ? x + w / 2 : edge === "left" ? x : x + w;
  return { x: along, y: side === "bottom" ? y + h : y };
}

/** Where a side note sits along its margin: its \`at\`, or else level with where its arrow lands. */
export function noteAt(annotation: Fit & Pick<Annotation, "to">, aspect?: number) {
  if (annotation.at !== undefined) return annotation.at;
  const point = target(annotation, aspect);
  return annotation.side === "left" || annotation.side === "right" ? point.y : point.x;
}

/**
 * Reads what an annotation draws and says: its mark, color, side, and note, but not where it sits. comark-charts
 * places the annotations in a chart itself and reads the rest here, so marks are checked the same everywhere.
 */
export function readMark(
  node: ElementNode,
  attrs: Record<string, unknown>,
  problems: Issue[],
): Pick<Annotation, "mark" | "color" | "side" | "note"> {
  const props = Object.fromEntries(
    Object.keys(MarkBlock.props).flatMap((key) =>
      attrs[key] === undefined ? [] : [[key, attrs[key]]],
    ),
  );
  // A `side` bound to data that isn't here yet may still give the mark a note, so nothing is said about it.
  const waits = attrs.side === undefined && Object.hasOwn(node[1], ":side");
  const { output, issues } = m.safeParse(MarkBlock, {
    name: "annotation",
    props,
    children: adapter.from(node).children,
    unbound: waits ? { side: "data" } : {},
  });
  problems.push(...report("annotation", MarkBlock, issues));
  const { mark = "box", color, side } = output;
  return { mark, color, side, note: childrenOf(node) };
}

/** Reads a `::compare` node: two screenshots numbered as one sequence, titled Before and After unless they say otherwise. */
export function readCompare(
  node: ElementNode,
  issues: Issue[],
  data: Data,
  names: Names = new Map(),
): Compare {
  const where = names.get(node) ?? "compare";
  const { output, issues: found } = parse(CompareBlock, node, data);
  const { title, mode = "columns", ink } = output;
  const own = issuesOf(found, "shots");
  const told = (list: m.Issue[]) => within(where, report("compare", CompareBlock, list));
  issues.push(...told(own.filter(({ path }) => path.length)));
  // A note beside one screenshot of a pair would sit against the other one and narrow its own image, and in a slider
  // its arrow would cross the divider. Those notes join the numbered list; notes above and below stay in their column.
  const sides = mode === "slider" ? [] : (["top", "bottom"] as const);
  const nodes = blocksOf(m.nodesOf(output, "shots"));
  const shots: Screenshot[] = [];
  for (const [index, item] of (output.shots ?? []).entries()) {
    const all = shots.flatMap((shot) => shot.annotations);
    const shot = screenshot(
      nodes[index]!,
      item,
      issuesOf(found, "shots", index),
      issues,
      data,
      names,
      {
        n: 1 + all.length,
        number: 1 + all.filter((annotation) => annotation.number).length,
        sides,
        ink,
      },
    );
    shots.push({ ...shot, title: shot.title ?? (shots.length ? "After" : "Before") });
  }
  // The checks of the pair come after what each screenshot says, by the names the whole document gives them.
  for (const { rule, message } of told(own.filter(({ path }) => !path.length)))
    issues.push({
      rule,
      message: rule.endsWith("viewport-mismatch")
        ? message.replace(
            /screenshot ([12])/g,
            (_, place) => names.get(nodes[Number(place) - 1]!) ?? "screenshot",
          )
        : message,
    });
  return { id: text(node[1].id) || undefined, title: title?.trim() || undefined, ink, mode, shots };
}

// Every screenshot is named by its src when no other screenshot shares it, and otherwise by its position and alt.
function name(nodes: Node[], data: Data): Names {
  const shots: ElementNode[] = [];
  const compares: ElementNode[] = [];
  const walk = (list: Node[]) => {
    for (const node of list) {
      if (!isElement(node)) continue;
      if (node[0] === "screenshot") shots.push(node);
      else {
        if (node[0] === "compare") compares.push(node);
        if (node[0] !== "annotation") walk(childrenOf(node));
      }
    }
  };
  walk(nodes);
  const names: Names = new Map();
  const prop = (node: ElementNode, key: string) =>
    text(adapter.from(node, { data: { ...data } }).props[key]);
  const srcs = shots.map((node) => prop(node, "src"));
  for (const [index, node] of shots.entries()) {
    const src = srcs[index]!;
    const alt = prop(node, "alt");
    names.set(
      node,
      src && srcs.indexOf(src) === srcs.lastIndexOf(src)
        ? `screenshot ${quote(src)}`
        : `screenshot ${index + 1}${alt ? ` (${quote(alt)})` : ""}`,
    );
  }
  for (const [index, node] of compares.entries()) {
    const title = prop(node, "title");
    names.set(node, `compare ${index + 1}${title ? ` (${quote(title)})` : ""}`);
  }
  return names;
}

/** Marks a `::screenshot` drawn as a thumbnail in a table cell. It's a `data-` attribute, so it's never an unknown prop. */
export const THUMBNAIL = "data-thumbnail";

/**
 * A table cell holds one line of Markdown, so it can't hold a `::screenshot` and its annotations. The block is written
 * anywhere in the document with an id, and the cell names it: `:screenshot{of="id"}`. This moves the block into each
 * cell that names it, marked as a thumbnail, so it's drawn once, where the table shows it. A name that finds no block,
 * or sits outside a table, is dropped and reported.
 */
export function thumbnails(nodes: Node[]): Issue[] {
  const issues: Issue[] = [];
  // A parent is the document's list of nodes or an element, whose children follow its tag and attributes.
  type Parent = unknown[];
  const blocks = new Map<string, { node: ElementNode; parent: Parent }>();
  const names: { node: ElementNode; parent: Parent; cell: boolean }[] = [];
  const walk = (list: Node[], parent: Parent, cell: boolean) => {
    for (const node of list) {
      if (!isElement(node)) continue;
      const [tag, attrs] = node;
      if (tag === "screenshot") {
        const id = text(attrs.id);
        if (attrs.of !== undefined) names.push({ node, parent, cell });
        // One written in the cell itself, with its `src`, is a thumbnail there, and never the block another cell names.
        else if (cell) attrs[THUMBNAIL] = "";
        else if (id && !blocks.has(id)) blocks.set(id, { node, parent });
      } else if (tag !== "compare" && tag !== "annotation")
        walk(childrenOf(node), node, cell || tag === "td" || tag === "th");
    }
  };
  walk(nodes, nodes, false);
  const moved = new Set<string>();
  for (const { node, parent, cell } of names) {
    const id = text(node[1].of).replace(/^#/, "");
    const block = blocks.get(id);
    const written = `\`:screenshot{of=${JSON.stringify(id)}}\``;
    let thumbnail: ElementNode | undefined;
    if (!cell)
      issues.push({
        rule: "comark/annotate/thumbnail-outside-table",
        message: `${written} is outside a table, and it only draws a screenshot as a thumbnail in a table cell. Move it into a cell, or write the \`::screenshot\` block here.`,
      });
    else if (!block)
      issues.push({
        rule: "comark/annotate/unknown-screenshot",
        message: `${written} names no standalone screenshot in this document. Give a \`::screenshot\` block outside a \`::compare\` that id, as \`::screenshot{#${id || "id"} …}\`, or fix \`of\`.`,
      });
    else {
      // A second cell that names the block draws its own copy, and an id stays unique.
      const [tag, attrs, ...children] = moved.has(id) ? structuredClone(block.node) : block.node;
      if (moved.has(id)) delete attrs.id;
      thumbnail = [tag, { ...attrs, [THUMBNAIL]: "" }, ...children];
      moved.add(id);
    }
    const at = parent.indexOf(node);
    if (thumbnail) parent[at] = thumbnail;
    else parent.splice(at, 1);
  }
  for (const id of moved) {
    const { node, parent } = blocks.get(id)!;
    parent.splice(parent.indexOf(node), 1);
  }
  return issues;
}

/** Every problem in a document's screenshots, compares, and annotations. */
export function check(nodes: Node[], data: Data): Issue[] {
  const issues: Issue[] = [];
  const names = name(nodes, data);
  let stray = 0;
  const walk = (list: Node[]) => {
    for (const node of list) {
      if (!isElement(node)) continue;
      if (node[0] === "compare") readCompare(node, issues, data, names);
      else if (node[0] === "screenshot") readScreenshot(node, issues, data, names);
      // comark-charts checks the annotations in a chart, which point at data rather than at a box.
      else if (node[0] === "chart") continue;
      else if (node[0] === "annotation") {
        const note = textContent(["div", {}, ...childrenOf(node)])
          .trim()
          .slice(0, 40);
        issues.push({
          rule: "comark/annotate/annotation-outside-screenshot",
          message: `annotation ${++stray} outside a screenshot${note ? ` (${quote(note)})` : ""}: it has nothing to point at. Move it inside the \`::screenshot\` it marks, as a direct child.`,
        });
      } else walk(childrenOf(node));
    }
  };
  walk(nodes);
  return issues;
}
