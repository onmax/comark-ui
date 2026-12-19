import * as m from "markshape";
import { typeOf } from "markshape/comark";
import { type Mark, marks } from "./marks.ts";
import { childrenOf, isElement } from "../../../shared/nodes.ts";
import { scalar } from "../../../shared/text.ts";
import { isWebUrl } from "../../../shared/url.ts";

/** How a compare shows its pair: side by side, or laid over each other with a divider the reader drags. */
export const MODES = ["columns", "slider"] as const;
export type Mode = (typeof MODES)[number];

/** Named colors, each with one meaning. Anything else must be a hex color. */
export const PALETTE = ["red", "amber", "green", "blue", "violet", "gray"] as const;

export const SIDES = ["left", "right", "top", "bottom"] as const;
export type Side = (typeof SIDES)[number];

// Screenshots, compares, and annotations only work as direct children; deeper ones would be dropped or unchecked.
const BLOCKS = ["annotation", "screenshot", "compare"] as const;
export type BlockName = (typeof BLOCKS)[number];

// Quotes what an author wrote, so a quote inside it can't blur where the name ends. A bound object is quoted as JSON,
// unless it is a revoked proxy, which a renderer's `data` may hold and nothing can print.
export const quote = (value: unknown) => {
  try {
    return JSON.stringify(scalar(value) ?? value ?? "");
  } catch {
    return '"<unprintable value>"';
  }
};
// Allow half a percent of rounding error when an agent converts pixels to percentages.
const EDGE = 100.5;

const percent = m.pipe(m.number(), m.minValue(0), m.maxValue(100));
const size = m.pipe(
  m.number(),
  m.check((value: number) => value > 0, "Write a size above 0."),
  m.maxValue(100),
);
// Alpha hex colors are left out: a transparent one would hide the mark.
const color = m.optional(
  m.pipe(
    m.string(),
    m.regex(
      new RegExp(`^(?:${PALETTE.join("|")}|#(?:[\\da-fA-F]{3}|[\\da-fA-F]{6}))$`),
      `Write ${PALETTE.join(", ")}, or a 3- or 6-digit hex color like #e5484d.`,
    ),
  ),
);
const required = m.pipe(m.string(), m.minLength(1));

const COMMENT = /^<!--[^]*-->$/;
// Comments render nothing, so they don't count as a note; an image does.
const hasContent = (nodes: m.Nodes): boolean =>
  nodes.some((node) => {
    if (typeof node === "string") return node.trim() !== "";
    if (node[0] === null) return Boolean(node[1].$?.html) && !COMMENT.test(node[2]);
    return typeOf(node) === "html" || node[0] === "img" || hasContent(childrenOf(node));
  });
const holds = (nodes: m.Nodes, name: BlockName): boolean =>
  nodes.some((node) => {
    if (!isElement(node)) return false;
    return typeOf(node) === "block" && BLOCKS.some((block) => block === node[0])
      ? node[0] === name
      : holds(childrenOf(node), name);
  });
const nested = m.check<m.Nodes>(
  (nodes) =>
    BLOCKS.filter((name) => holds(nodes, name)).map((name) => ({
      fix: `\`${name}\` can't go inside a note or caption.${name === "annotation" ? " Annotations must be direct children of a screenshot." : " Move it out after the block."}`,
    })),
  "",
  { id: "nested-block" },
);
const note = m.pipe(
  m.richText(),
  m.check<m.Nodes>(hasContent, "write a note explaining what the mark points at.", {
    id: "missing-note",
  }),
  nested,
);

const TO =
  'must be the point the arrow lands on, as two percentages of the image from 0 to 100, like to="42,18"';
const PERCENT = /^(?:\d+(?:\.\d*)?|\.\d+)$/;
/** The point a `to` names, when it is two percentages. */
export const point = (written = "") => {
  const [x, y, extra] = written
    .trim()
    .split(/\s*,\s*|\s+/)
    .map((part) => (PERCENT.test(part) ? Number(part) : Number.NaN));
  return x! <= 100 && y! <= 100 && extra === undefined ? { x: x!, y: y! } : undefined;
};

// SAFETY: `marks` is a record keyed by Mark, so its own keys are the Mark names.
const markNames = Object.keys(marks) as Mark[];
const markProps = {
  mark: m.optional(m.picklist(markNames), "box"),
  color,
  side: m.optional(m.picklist(SIDES)),
};
const visible = m.check<{ mark: Mark; side?: Side }>(
  ({ mark, side }) => mark !== "none" || side !== undefined,
  '`mark="none"` draws nothing, so without a `side` note nothing points at the spot. Add `side="top"`, `"bottom"`, `"left"`, or `"right"`, or pick a visible mark such as `box`.',
  { id: "invisible-mark" },
);

/** What an annotation draws and says, wherever it sits: comark-charts places the annotations in a chart itself. */
export const MarkBlock = m.pipe(
  m.block("annotation", { props: markProps, fragments: { note } }),
  visible,
);

type Box = { x: number; y: number; w: number; h: number };
/** The shape of an `::annotation` in a screenshot: its box, its mark, where its note goes, and the note. */
export const AnnotationBlock = m.pipe(
  m.block("annotation", {
    description:
      "A mark on the screenshot and the note that explains it. `x`, `y`, `w` and `h` are percentages of the image.",
    props: {
      x: percent,
      y: percent,
      w: size,
      h: size,
      ...markProps,
      at: m.optional(percent),
      to: m.optional(
        m.pipe(
          m.string(),
          m.check((written: string) => !!point(written), `\`to\` ${TO}.`),
        ),
      ),
    },
    fragments: { note },
  }),
  m.check<Box>(
    ({ x, y, w, h }) => x + w <= EDGE && y + h <= EDGE,
    "the box runs past the image edge. Keep x + w and y + h within 100.",
    { id: "box-outside-image" },
  ),
  // Fractions such as x=0.25 are the likeliest slip when converting pixels; a real box this small would be a speck.
  m.check<Box>(
    ({ x, y, w, h }) =>
      [x, y, w, h].some((value) => value > 1) || [x, y, w, h].every(Number.isInteger),
    "`x`, `y`, `w`, and `h` are all 1 or less, so the box is a speck in the top left corner. They're percentages: multiply each by 100, so x=0.25 becomes x=25.",
    { id: "box-as-fraction" },
  ),
  visible,
  m.check<{ side?: Side; at?: number; to?: string }>(
    ({ side, at, to }) => side !== undefined || (at === undefined && to === undefined),
    ({ at }) =>
      `\`${at === undefined ? "to" : "at"}\` places a side note and its arrow, so it needs a \`side\`. Add \`side="top"\`, \`"bottom"\`, \`"left"\`, or \`"right"\`.`,
    { id: "needs-side" },
  ),
);

const VIEWPORT = /^\s*(\d+)\s*[x×]\s*(\d+)\s*$/i;
/** The capture size a `viewport` names, in pixels. */
export const sizeOf = (viewport = "") => {
  const size = VIEWPORT.exec(viewport);
  return size ? { width: Number(size[1]), height: Number(size[2]) } : undefined;
};
const HREF = "`href` must be an http:// or https:// URL with a host. Link the page you captured.";

/** The shape of a `::screenshot`: the image, its annotations, and the caption under them. */
export const ScreenshotBlock = m.block("screenshot", {
  description: "A screenshot with a mark and a note for each thing to look at, then its caption.",
  props: {
    src: required,
    alt: required,
    title: m.optional(m.string()),
    href: m.optional(m.pipe(m.string(), m.check(isWebUrl, HREF))),
    viewport: m.optional(
      m.pipe(m.string(), m.regex(VIEWPORT, "Write the capture size in pixels, like 1440x900.")),
    ),
    ink: color,
  },
  fragments: { annotations: m.array(AnnotationBlock), caption: m.pipe(m.richText(), nested) },
});

type Pair = { shots: readonly { src: string; viewport?: string }[] };
const px = (viewport?: string) => Object.values(sizeOf(viewport) ?? {}).join("x");
/** The shape of a `::compare`: two screenshots of one screen, before and after. */
export const CompareBlock = m.pipe(
  m.block("compare", {
    description: "Two screenshots of one screen, before and after, numbered as one sequence.",
    props: {
      title: m.optional(m.string()),
      mode: m.optional(m.picklist(MODES), "columns"),
      ink: color,
    },
    fragments: {
      shots: m.array(ScreenshotBlock),
      extra: m.pipe(
        m.richText(),
        m.check<m.Nodes>(
          (extra) => !hasContent(extra),
          (extra) => {
            const found = extra
              .filter((node) => hasContent([node]))
              .map((node) => {
                const kind = typeOf(node);
                if (kind === "paragraph") return "text";
                return `\`${kind === "block" && isElement(node) ? node[0] : kind}\``;
              });
            return `only \`screenshot\` blocks can go inside a compare (found ${[...new Set(found)].join(", ")}). Move it before or after the compare.`;
          },
          { id: "compare-content" },
        ),
      ),
    },
  }),
  m.check<Pair>(
    ({ shots }) => shots.length === 2,
    ({ shots }) =>
      `needs exactly two screenshots, before and after (got ${shots.length}). ${shots.length < 2 ? "Add the missing one" : "Split the rest into another compare"}.`,
    { id: "compare-screenshot-count" },
  ),
  m.check<Pair>(
    ({ shots: [before, after, extra] }) =>
      !before || !after || !!extra || before.src.trim() !== after.src.trim(),
    ({ shots }) =>
      `both screenshots show ${quote(shots[0]!.src.trim())}, so there's no change to see. Point the after screenshot at the new capture.`,
    { id: "compare-same-image" },
  ),
  // The reader puts its own name for each screenshot in place of `screenshot 1` and `screenshot 2`.
  m.check<Pair>(
    ({ shots: [before, after] }) =>
      !sizeOf(before?.viewport) ||
      !sizeOf(after?.viewport) ||
      px(before?.viewport) === px(after?.viewport),
    ({ shots: [before, after] }) =>
      `screenshot 1 was captured at ${px(before?.viewport)} and screenshot 2 at ${px(after?.viewport)}, so they can't be compared. Recapture both at the same viewport.`,
    { id: "compare-viewport-mismatch" },
  ),
);

// Comark's own attributes, which a host may style or test by, so they aren't reported.
export const NATIVE = /^(?:id|class|style|data-.+|aria-.+)$/i;
/** Names an author is likely to guess, and what to write instead. */
export const HINTS: Record<BlockName, Record<string, string>> = {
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

const position = (key: string, range: string) => (got: unknown) =>
  got === undefined || got === ""
    ? `\`${key}\` is required: a percentage of the image, a number without %, ${range}.`
    : `\`${key}\` must be a percentage of the image, a number without %, ${range} (got ${quote(got)}).`;
const colored = (key: string, example: string) => (got: unknown) =>
  `\`${key}\` must be ${PALETTE.join(", ")}, or a 3- or 6-digit hex color like ${example} (got ${quote(got)}).`;
/** The rule and the sentence for a prop that is missing or can't be read, given what was written. */
export const SENTENCES = new Map<string, [kind: string, sentence: (got: unknown) => string]>(
  Object.entries({
    src: ["missing-src", () => "`src` is required. Point it at the image file."],
    alt: ["missing-alt", () => "`alt` is required. Describe what the screenshot shows."],
    href: ["invalid-href", () => HREF],
    viewport: [
      "invalid-viewport",
      (got) =>
        `\`viewport\` must be the capture size in pixels, like 1440x900 (got ${quote(got)}).`,
    ],
    ink: ["invalid-color", colored("ink", "#8b5cf6")],
    color: ["invalid-color", colored("color", "#e5484d")],
    x: ["invalid-position", position("x", "from 0 to 100")],
    y: ["invalid-position", position("y", "from 0 to 100")],
    w: ["invalid-position", position("w", "above 0 and up to 100")],
    h: ["invalid-position", position("h", "above 0 and up to 100")],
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
  }),
);
