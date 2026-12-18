import type { ElementNode, Node } from "comark";
import { textContent } from "comark/utils";
import * as m from "markshape";
import { comark } from "markshape/comark";
import { type Mark, marks } from "./marks.ts";
import { pixels, place } from "./place.ts";
import { childrenOf, isElement } from "../../../shared/nodes.ts";
import { propsOf, type Data } from "../../../shared/props.ts";
import { rule, ruled } from "../../../shared/rules.ts";
import { text } from "../../../shared/text.ts";
import { isWebUrl } from "../../../shared/url.ts";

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

/** How a compare shows its pair: side by side, or laid over each other with a divider the reader drags. */
export const MODES = ["columns", "slider"] as const;
export type Mode = (typeof MODES)[number];

export interface Compare {
  /** The author's id, which links and comark-xref references point at. */
  id?: string;
  title?: string;
  ink?: string;
  mode: Mode;
  shots: Screenshot[];
}

/** Named colors, each with one meaning. Anything else must be a hex color. */
export const PALETTE = ["red", "amber", "green", "blue", "violet", "gray"] as const;

/** One problem: the comark-linter rule it falls under, and the sentence that names its block and the fix. */
export type Issue = { rule: `comark/annotate/${string}`; message: string };

// Prefixes each problem with the block it's in, keeping its rule.
const within = (where: string, problems: Issue[]): Issue[] =>
  problems.map(({ rule, message }) => ({ rule, message: `${where}: ${message}` }));

// What `check` calls each screenshot and compare in its messages. The renderer reports nothing, so it needs no names.
type Names = Map<ElementNode, string>;

// Only the renderer's `data` and the parent's `props` are unknown while parsing; frontmatter and meta are already here.
const later = (path: string) => /^(?:data|props)(?:\.|$)/.test(path);
// Quotes what an author wrote, so a quote inside it can't blur where the name ends.
const quote = (value: unknown) => JSON.stringify(String(value));
// Allow half a percent of rounding error when an agent converts pixels to percentages.
const EDGE = 100.5;
const SIDES = ["left", "right", "top", "bottom"] as const;
export type Side = (typeof SIDES)[number];
// Notes on one side closer than this would likely overlap: % of the image height for left and right, of its
// width for top and bottom. A heuristic, since the text itself can't be measured.
const SIDE_GAP = { left: 12, right: 12, top: 25, bottom: 25 };
// styles.ts links marks and notes for this many annotations per screenshot or compare.
const MAX_LINKED = 40;
// Screenshots, compares, and annotations only work as direct children; deeper ones would be dropped or unchecked.
const BLOCKS = ["annotation", "screenshot", "compare"] as const;
type BlockName = (typeof BLOCKS)[number];

const PERCENT = /^(?:\d+(?:\.\d*)?|\.\d+)$/;
const RANGES = { from: "from 0 to 100", above: "above 0 and up to 100" };
/**
 * A percentage of the image as an author writes it: plain decimals, from a fence, a YAML block, or a binding.
 * markshape's `number()` also reads `0x10` and `1e2`, and a check after it sees the number and not what was written.
 */
const percent = <Optional extends boolean>(
  range: keyof typeof RANGES,
  optional: Optional,
): m.StandardSchemaV1<unknown, Optional extends true ? number | undefined : number> => ({
  "~standard": {
    version: 1,
    vendor: "comark-annotate",
    validate(raw) {
      const written = text(raw);
      // SAFETY: an optional percentage is `number | undefined`, and only an optional one reaches this line.
      if (optional && !written && (typeof raw !== "object" || raw === null))
        return { value: undefined as Optional extends true ? undefined : never };
      const value = PERCENT.test(written) ? Number(written) : Number.NaN;
      return value <= 100 && (range === "from" || value > 0)
        ? { value }
        : { issues: [{ message: `write a number without %, ${RANGES[range]}` }] };
    },
  },
});

// Alpha hex colors are left out: a transparent one would hide the mark.
const color = m.optional(
  m.pipe(
    m.string(),
    m.pattern(
      new RegExp(`^(?:${PALETTE.join("|")}|#(?:[\\da-fA-F]{3}|[\\da-fA-F]{6}))$`),
      `Write ${PALETTE.join(", ")}, or a 3- or 6-digit hex color like #e5484d.`,
    ),
  ),
);
const required = m.pipe(m.string(), m.minLength(1));

const COMMENT = /^<!--[^]*-->$/;
// Comments render nothing, so they don't count as a note; an image does.
const hasContent = (nodes: m.Nodes): boolean =>
  nodes.some((node) =>
    node.type === "html"
      ? !COMMENT.test(node.value ?? "")
      : node.type === "image" ||
        (node.value ?? "").trim() !== "" ||
        hasContent(node.children ?? []),
  );
const holds = (nodes: m.Nodes, name: BlockName): boolean =>
  nodes.some((node) =>
    node.type === "block" && BLOCKS.some((block) => block === node.attrs?.name)
      ? node.attrs?.name === name
      : holds(node.children ?? [], name),
  );
// One check per block name, since a check raises one issue.
const nested = BLOCKS.map((name) =>
  rule<m.Rest>(
    "nested-block",
    (nodes) => !holds(nodes, name),
    `\`${name}\` can't go inside a note or caption.${name === "annotation" ? " Annotations must be direct children of a screenshot." : " Move it out after the block."}`,
  ),
);
const note = m.pipe(
  m.rest(),
  rule<m.Rest>("missing-note", hasContent, "write a note explaining what the mark points at."),
  ...nested,
);

/**
 * A rule between the props of one block. `reads` names the props it needs, so it waits while one of them has a
 * problem of its own or is bound to data only the renderer has.
 */
interface Check<I> {
  id: string;
  reads: readonly string[];
  holds: (value: I) => boolean;
  fix: string | ((value: I) => string);
}
const actions = <I>(checks: readonly Check<I>[]) =>
  checks.map(({ id, holds, fix }) => rule<I>(id, holds, fix));

const TO =
  'must be the point the arrow lands on, as two percentages of the image from 0 to 100, like to="42,18"';
const point = (written: string) => {
  const [x, y, extra] = written
    .trim()
    .split(/\s*,\s*|\s+/)
    .map((part) => (PERCENT.test(part) ? Number(part) : Number.NaN));
  return x! <= 100 && y! <= 100 && extra === undefined ? { x: x!, y: y! } : undefined;
};

const markProps = {
  mark: m.optional(m.picklist(Object.keys(marks) as Mark[]), "box"),
  color,
  side: m.optional(m.picklist(SIDES)),
};
type MarkData = { mark?: Mark; side?: Side };
type Box = MarkData & { x?: number; y?: number; w?: number; h?: number; at?: number; to?: string };

const MARK_CHECKS: Check<MarkData>[] = [
  {
    id: "invisible-mark",
    reads: ["mark", "side"],
    holds: ({ mark, side }) => mark !== "none" || side !== undefined,
    fix: '`mark="none"` draws nothing, so without a `side` note nothing points at the spot. Add `side="top"`, `"bottom"`, `"left"`, or `"right"`, or pick a visible mark such as `box`.',
  },
];
const sizes = ({ x = 0, y = 0, w = 0, h = 0 }: Box) => [x, y, w, h] as const;
const BOX_CHECKS: Check<Box>[] = [
  {
    id: "box-outside-image",
    reads: ["x", "y", "w", "h"],
    holds: ({ x = 0, y = 0, w = 0, h = 0 }) => x + w <= EDGE && y + h <= EDGE,
    fix: "the box runs past the image edge. Keep x + w and y + h within 100.",
  },
  {
    // Fractions such as x=0.25 are the likeliest slip when converting pixels; a real box this small would be a speck.
    id: "box-as-fraction",
    reads: ["x", "y", "w", "h"],
    holds: (box) =>
      sizes(box).some((value) => value > 1) || sizes(box).every((value) => Number.isInteger(value)),
    fix: "`x`, `y`, `w`, and `h` are all 1 or less, so the box is a speck in the top left corner. They're percentages: multiply each by 100, so x=0.25 becomes x=25.",
  },
  ...MARK_CHECKS,
  {
    id: "needs-side",
    reads: ["side", "at", "to"],
    holds: ({ side, at, to }) => side !== undefined || (at === undefined && to === undefined),
    fix: ({ at }) =>
      `\`${at === undefined ? "to" : "at"}\` places a side note and its arrow, so it needs a \`side\`. Add \`side="top"\`, \`"bottom"\`, \`"left"\`, or \`"right"\`.`,
  },
];

/** What an annotation draws and says, wherever it sits: comark-charts places the annotations in a chart itself. */
const MarkBlock = m.pipe(
  m.block("annotation", { props: markProps, fragments: { note } }),
  ...actions(MARK_CHECKS),
);

/** The shape of an `::annotation` in a screenshot: its box, its mark, where its note goes, and the note. */
export const AnnotationBlock = m.pipe(
  m.block("annotation", {
    description:
      "A mark on the screenshot and the note that explains it. `x`, `y`, `w` and `h` are percentages of the image.",
    props: {
      x: percent("from", false),
      y: percent("from", false),
      w: percent("above", false),
      h: percent("above", false),
      ...markProps,
      at: percent("from", true),
      to: m.optional(
        m.pipe(
          m.string(),
          rule<string>(
            "invalid-position",
            (written) => point(written) !== undefined,
            (written) => `\`to\` ${TO} (got ${quote(written.trim())}).`,
          ),
        ),
      ),
    },
    fragments: { note },
  }),
  ...actions(BOX_CHECKS),
);

const VIEWPORT = /^\s*(\d+)\s*[x×]\s*(\d+)\s*$/i;
const HREF = "`href` must be an http:// or https:// URL with a host. Link the page you captured.";

/** The shape of a `::screenshot`: the image, its annotations, and the caption under them. */
export const ScreenshotBlock = m.block("screenshot", {
  description: "A screenshot with a mark and a note for each thing to look at, then its caption.",
  props: {
    src: required,
    alt: required,
    title: m.optional(m.string()),
    href: m.optional(m.pipe(m.string(), rule<string>("invalid-href", isWebUrl, HREF))),
    viewport: m.optional(
      m.pipe(m.string(), m.pattern(VIEWPORT, "Write the capture size in pixels, like 1440x900.")),
    ),
    ink: color,
  },
  fragments: { annotations: m.children(AnnotationBlock), caption: m.pipe(m.rest(), ...nested) },
});

/** The shape of a `::compare`: two screenshots of one screen, before and after. */
export const CompareBlock = m.block("compare", {
  description: "Two screenshots of one screen, before and after, numbered as one sequence.",
  props: {
    title: m.optional(m.string()),
    mode: m.optional(m.picklist(MODES), "columns"),
    ink: color,
  },
  fragments: {
    shots: m.children(ScreenshotBlock),
    extra: m.pipe(
      m.rest(),
      rule<m.Rest>(
        "compare-content",
        (extra) => !hasContent(extra),
        (extra) => {
          const found = extra
            .filter((node) => hasContent([node]))
            .map((node) =>
              node.type === "paragraph"
                ? "text"
                : `\`${node.type === "block" ? String(node.attrs?.name) : node.type}\``,
            );
          return `only \`screenshot\` blocks can go inside a compare (found ${[...new Set(found)].join(", ")}). Move it before or after the compare.`;
        },
      ),
    ),
  },
});

// Comark's own attributes, which a host may style or test by, so they aren't reported.
const NATIVE = /^(?:id|class|style|data-.+|aria-.+)$/i;
// Names an author is likely to guess, and what to write instead.
const HINTS: Record<BlockName, Record<string, string>> = {
  screenshot: {
    label: "Did you mean `title`?",
    url: "Did you mean `href`?",
    color: "Did you mean `ink`? It colors every mark in the screenshot.",
    caption: "Write the caption as Markdown inside the block, after the annotations.",
    width: "The image keeps its own size; set `viewport` to record the capture size.",
    height: "The image keeps its own size; set `viewport` to record the capture size.",
  },
  compare: {
    label: "Did you mean `title`?",
    color: "Did you mean `ink`? It colors every mark in the compare.",
    viewport: "Set `viewport` on each screenshot instead.",
  },
  annotation: {
    width: "Did you mean `w`?",
    height: "Did you mean `h`?",
    colour: "Did you mean `color`?",
    left: "Did you mean `x`?",
    top: "Did you mean `y`?",
    target: "Did you mean `to`?",
    point: "Did you mean `to`?",
    label: "Write the note as the block's content.",
    title: "Write the note as the block's content.",
    note: "Write the note as the block's content.",
    text: "Write the note as the block's content.",
  },
};

const position = (key: string, range: keyof typeof RANGES) => (got: unknown) =>
  got === undefined || got === ""
    ? `\`${key}\` is required: a percentage of the image, a number without %, ${RANGES[range]}.`
    : `\`${key}\` must be a percentage of the image, a number without %, ${RANGES[range]} (got ${quote(got)}).`;
const colored = (key: string, example: string) => (got: unknown) =>
  `\`${key}\` must be ${PALETTE.join(", ")}, or a 3- or 6-digit hex color like ${example} (got ${quote(got)}).`;
// The rule and the sentence for a prop that is missing or can't be read, given what was written.
const SENTENCES: Record<string, [kind: string, sentence: (got: unknown) => string]> = {
  src: ["missing-src", () => "`src` is required. Point it at the image file."],
  alt: ["missing-alt", () => "`alt` is required. Describe what the screenshot shows."],
  href: ["invalid-href", () => HREF],
  viewport: [
    "invalid-viewport",
    (got) => `\`viewport\` must be the capture size in pixels, like 1440x900 (got ${quote(got)}).`,
  ],
  ink: ["invalid-color", colored("ink", "#8b5cf6")],
  color: ["invalid-color", colored("color", "#e5484d")],
  x: ["invalid-position", position("x", "from")],
  y: ["invalid-position", position("y", "from")],
  w: ["invalid-position", position("w", "above")],
  h: ["invalid-position", position("h", "above")],
  at: [
    "invalid-position",
    (got) =>
      `\`at\` must be where the note sits along its margin, a percentage of the image from 0 to 100 (got ${quote(got)}).`,
  ],
  to: ["invalid-position", (got) => `\`to\` ${TO} (got ${quote(got)}).`],
  mark: [
    "unknown-mark",
    (got) => `\`mark\` must be one of ${Object.keys(marks).join(", ")} (got ${quote(got)}).`,
  ],
  side: [
    "invalid-side",
    (got) => `\`side\` must be left, right, top, or bottom (got ${quote(got)}).`,
  ],
  mode: [
    "invalid-mode",
    (got) =>
      `\`mode\` is ${quote(got)}, which isn't a compare mode. Use \`columns\` (side by side, the default) or \`slider\`.`,
  ],
};

const adapter = comark();

interface Parsed<O> {
  output: Partial<O>;
  issues: m.Issue[];
  /** Props nothing can check while parsing: bound to data only the renderer has, or left out as unsafe. */
  hidden: string[];
  /** The bound `src` or `href` Comark leaves out, since it resolves to an unsafe URL such as javascript:. */
  unsafe: string[];
  /** Whether the block has a prop named `__proto__`, which markshape's adapter sets as a prototype and loses. */
  proto: boolean;
}

function parseWith<S extends m.BlockSchema>(
  schema: S,
  node: ElementNode,
  data: Data,
): Parsed<m.InferOutput<S>> {
  const block = adapter.from(node, { data: { ...data } });
  const props = { ...block.props };
  // markshape keeps a bound URL that Comark's renderers drop, and the binding wins over a plain value next to it.
  const unsafe = ["src", "href"].filter((key) => {
    const bound = `:${key}`;
    return (
      Object.hasOwn(schema.props, key) &&
      Object.hasOwn(node[1], bound) &&
      !Object.hasOwn(propsOf([node[0], { [bound]: node[1][bound] }], data), key)
    );
  });
  for (const key of unsafe) {
    if (Object.hasOwn(node[1], key)) props[key] = node[1][key];
    else delete props[key];
  }
  const unbound = Object.entries(block.unbound ?? {});
  const result = m.safeParse(schema, {
    ...block,
    props,
    unbound: Object.fromEntries(unbound.filter(([, path]) => !later(path))),
  });
  return {
    output: result.output,
    issues: result.issues,
    hidden: [...unsafe, ...unbound.flatMap(([key, path]) => (later(path) ? [key] : []))],
    unsafe,
    proto: Object.keys(node[1]).some((key) => /^:?__proto__$/.test(key)),
  };
}

// markshape writes a value it refuses into its sentence with `String()`, which throws on a hostile bound value such
// as a revoked proxy, in this block or in one nested in it. Without the data, those props read as unresolved.
function parse<S extends m.BlockSchema>(schema: S, node: ElementNode, data: Data) {
  try {
    return parseWith(schema, node, data);
  } catch {
    return parseWith(schema, node, { frontmatter: {}, meta: {}, data: {}, props: {} });
  }
}

// markshape names a block by its heading or `title` and this package by its image and place, so each sentence is
// this package's own, built from the parts of the issue. Unknown props and broken bindings come first.
function report<I>(
  name: BlockName,
  schema: m.BlockSchema,
  { output, issues, hidden, unsafe, proto }: Parsed<I>,
  checks: readonly Check<Partial<I>>[],
): Issue[] {
  const first: Issue[] = [];
  const rest: Issue[] = [];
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
  for (const key of unsafe)
    first.push({
      rule: "comark/annotate/unsafe-bound-url",
      message: `\`:${key}\` resolves to an unsafe URL, so it's left out. Use an http:// or https:// URL${key === "src" ? " or a path to the image file" : ""}.`,
    });
  const own = issues.filter(
    ({ path }) => !Object.hasOwn(schema.fragments, String(path[0])) || path.length === 1,
  );
  for (const issue of own) {
    const key = String(issue.path[0]);
    if (issue.code === "prop-unknown") unknown(key, issue.fix);
    else if (issue.code === "prop-unbound") {
      if (valid.includes(key))
        first.push({
          rule: "comark/annotate/undefined-binding",
          message: `\`:${key}\` points at ${String(issue.received)}, which is undefined. Fix the path or set \`${key}\` directly.`,
        });
      else if (!NATIVE.test(key)) unknown(key);
    } else if (issue.code === "custom") {
      const [kind, sentence] = ruled(issue);
      // markshape runs a block's checks only when nothing else is wrong with it, so they run below instead.
      if (!checks.some(({ id }) => id === kind))
        rest.push({ rule: `comark/annotate/${kind}`, message: sentence });
    } else if (Object.hasOwn(SENTENCES, key) && !hidden.includes(key)) {
      const [kind, sentence] = SENTENCES[key]!;
      rest.push({ rule: `comark/annotate/${kind}`, message: sentence(issue.received) });
    }
  }
  if (proto) unknown("__proto__");
  const off = new Set([...hidden, ...own.map(({ path }) => String(path[0]))]);
  for (const { id, reads, holds, fix } of checks)
    if (!reads.some((key) => off.has(key)) && !holds(output))
      rest.push({
        rule: `comark/annotate/${id}`,
        message: typeof fix === "function" ? fix(output) : fix,
      });
  return [...first, ...rest];
}

/** Reads a `::screenshot` node, counting on from `start`. Problems go to `issues`; rendering never throws. */
export function readScreenshot(
  node: ElementNode,
  issues: Issue[],
  data: Data,
  names: Names = new Map(),
  start: { n: number; number: number; sides?: readonly Side[]; ink?: string } = {
    n: 1,
    number: 1,
  },
): Screenshot {
  let number = start.number;
  const where = names.get(node) ?? "screenshot";
  const parsed = parse(ScreenshotBlock, node, data);
  const { src = "", alt = "", title, href, viewport = "", ink = start.ink } = parsed.output;
  const size = VIEWPORT.exec(viewport);
  const aspect = size ? Number(size[2]) / Number(size[1]) : undefined;
  issues.push(...within(where, report("screenshot", ScreenshotBlock, parsed, [])));

  // markshape reads the note and the caption as its own nodes, and the renderer draws Comark's.
  const annotations: Annotation[] = [];
  const caption: Node[] = [];
  for (const child of childrenOf(node)) {
    if (isElement(child) && child[0] === "annotation") {
      const n = start.n + annotations.length;
      const found: Issue[] = [];
      const annotation = readAnnotation(child, found, data);
      if (annotation.side && !(start.sides ?? SIDES).includes(annotation.side))
        annotation.side = undefined;
      const stamp = annotation.side ? undefined : number++;
      const index = annotations.length + 1;
      const label = `${where}, annotation ${index}${annotation.side ? ` (${annotation.side} note)` : stamp === index ? "" : ` (stamp ${stamp})`}`;
      issues.push(...within(label, found));
      if (n === MAX_LINKED + 1)
        issues.push({
          rule: "comark/annotate/too-many-annotations",
          message: `${where}: more than ${MAX_LINKED} annotations in one screenshot or compare. Hovering stops linking marks to notes after ${MAX_LINKED}; split it into several screenshots.`,
        });
      annotations.push({ ...annotation, color: annotation.color ?? ink, n, number: stamp });
    } else caption.push(child);
  }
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
    viewport: size ? { width: Number(size[1]), height: Number(size[2]) } : undefined,
    annotations,
    caption,
  };
}

function readAnnotation(node: ElementNode, problems: Issue[], data: Data): Omit<Annotation, "n"> {
  const parsed = parse(AnnotationBlock, node, data);
  problems.push(...report("annotation", AnnotationBlock, parsed, BOX_CHECKS));
  const { x = 0, y = 0, w = 0, h = 0, mark = "box", color, side, at, to = "" } = parsed.output;
  return { x, y, w, h, mark, color, side, at, to: point(to), note: childrenOf(node) };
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
    Object.keys(markProps).flatMap((key) => (attrs[key] === undefined ? [] : [[key, attrs[key]]])),
  );
  const { output, issues } = m.safeParse(MarkBlock, {
    name: "annotation",
    props,
    children: adapter.from(node).children,
  });
  // A `side` bound to data that isn't here yet may still give the mark a note.
  const hidden = attrs.side === undefined && Object.hasOwn(node[1], ":side") ? ["side"] : [];
  problems.push(
    ...report(
      "annotation",
      MarkBlock,
      { output, issues, hidden, unsafe: [], proto: false },
      MARK_CHECKS,
    ),
  );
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
  const parsed = parse(CompareBlock, node, data);
  const problems = within(where, report("compare", CompareBlock, parsed, []));
  const last = (issue: Issue) => issue.rule === "comark/annotate/invalid-mode";
  issues.push(...problems.filter((issue) => !last(issue)));
  const { title, mode, ink } = parsed.output;
  // A note beside one screenshot of a pair would sit against the other one and narrow its own image, and in a slider
  // its arrow would cross the divider. Those notes join the numbered list; notes above and below stay in their column.
  const sides = mode === "slider" ? [] : (["top", "bottom"] as const);
  const shots: Screenshot[] = [];
  const shotNames: string[] = [];
  for (const child of childrenOf(node)) {
    if (!isElement(child) || child[0] !== "screenshot") continue;
    const all = shots.flatMap((item) => item.annotations);
    const shot = readScreenshot(child, issues, data, names, {
      n: 1 + all.length,
      number: 1 + all.filter((annotation) => annotation.number).length,
      sides,
      ink,
    });
    shots.push({ ...shot, title: shot.title ?? (shots.length ? "After" : "Before") });
    shotNames.push(names.get(child) ?? "screenshot");
  }
  // markshape gives a parent only the nested blocks that have no problem, and these compare the pair as written,
  // by the names the whole document gives them.
  if (shots.length !== 2)
    issues.push({
      rule: "comark/annotate/compare-screenshot-count",
      message: `${where}: needs exactly two screenshots, before and after (got ${shots.length}). ${shots.length < 2 ? "Add the missing one" : "Split the rest into another compare"}.`,
    });
  else if (shots[0]!.src && shots[0]!.src === shots[1]!.src)
    issues.push({
      rule: "comark/annotate/compare-same-image",
      message: `${where}: both screenshots show ${quote(shots[0]!.src)}, so there's no change to see. Point the after screenshot at the new capture.`,
    });
  const [before, after] = shots.map((shot) => shot.viewport);
  const px = (size: { width: number; height: number }) => `${size.width}x${size.height}`;
  if (before && after && (before.width !== after.width || before.height !== after.height))
    issues.push({
      rule: "comark/annotate/compare-viewport-mismatch",
      message: `${where}: ${shotNames[0]} was captured at ${px(before)} and ${shotNames[1]} at ${px(after)}, so they can't be compared. Recapture both at the same viewport.`,
    });
  issues.push(...problems.filter(last));
  return {
    id: text(node[1].id) || undefined,
    title: title?.trim() || undefined,
    ink,
    mode: mode ?? "columns",
    shots,
  };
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
