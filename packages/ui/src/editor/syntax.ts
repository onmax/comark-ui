import { defineComarkPlugin, type MarkdownDocument } from "comark";
import cjk from "comark-cjk";
import critic from "comark-critic";
import deflist from "comark-deflist";
import footnotes from "comark-footnotes";
import {
  addRule,
  type MarkdownExit,
  SPAN,
  type StateInline,
  type Token,
} from "../../../../shared/markdown-it.ts";

/** The element around the two halves of `{~~old~>new~~}`, which comark-critic writes as a `del` beside an `ins`. */
export const SUBSTITUTION = "critic-sub";

// While the rule below tokenizes a substitution's own text, so comark-critic's rule reads its opener instead.
let inside = false;

// comark-critic writes `{~~old~>new~~}` and `{--old--}{++new++}` as the same two nodes, so this wraps a substitution to
// write it back as the author did. Its silent pass finds the end without pushing tokens.
function substitution(state: StateInline, silent: boolean) {
  if (silent || inside || !state.src.startsWith("{~~", state.pos)) return false;
  const start = state.pos;
  const max = state.posMax;
  const rules = state.md.inline.ruler.getRules("");
  const criticRule = rules[rules.indexOf(substitution) + 1];
  if (!criticRule?.(state, true)) return false;
  const end = state.pos;
  state.pos = start;
  state.push(`${SPAN}_open`, SUBSTITUTION, 1);
  state.posMax = end;
  inside = true;
  try {
    state.md.inline.tokenize(state);
  } finally {
    inside = false;
  }
  state.posMax = max;
  state.push(`${SPAN}_close`, SUBSTITUTION, -1);
  return true;
}

const substitutions = defineComarkPlugin(() => ({
  name: "editor-critic-substitutions",
  markdownItPlugins: [
    (md: MarkdownExit) =>
      addRule(md.inline.ruler, "before", ["critic"], "critic_substitution", substitution),
  ],
}));

// comark-footnotes' own rules mark definitions, references, and inline notes with their labels; its `post` would
// number them, and numbers can't be written back as the labels an author picked.
const footnoteMarkers = defineComarkPlugin(() => ({
  name: "editor-footnotes",
  markdownItPlugins: footnotes().markdownItPlugins,
}));

// Markdown resolves references before Comark builds the tree. A save would duplicate their URLs
// and drop the definitions. Each parse has its own token list, even when it shares the parser.
const withDefinitions = new WeakSet<Token[]>();
const linkDefinitions = defineComarkPlugin(() => ({
  name: "editor-link-definitions",
  markdownItPlugins: [
    (md: MarkdownExit) =>
      md.core.ruler.push("editor_link_definitions", ({ env, tokens }) => {
        if (env.references) withDefinitions.add(tokens);
      }),
  ],
  post({ tree, tokens }) {
    tree.meta.hasLinkDefinitions = withDefinitions.has(tokens);
  },
}));

// The line each top-level block starts on, by the tree a parse returned.
const starts = new WeakMap<MarkdownDocument, number[]>();
const blockStarts = defineComarkPlugin(() => ({
  name: "editor-block-starts",
  post({ tree, tokens }) {
    const lines = new Set<number>();
    for (const token of tokens)
      if (token.level === 0 && token.nesting !== -1 && token.map) lines.add(token.map[0]);
    starts.set(tree, [...lines]);
  },
}));

/** The line each top-level block of a tree read with `syntax` starts on, in order. */
export const blockStartsOf = (tree: MarkdownDocument): number[] => starts.get(tree) ?? [];

// Comark's alert plugin reads a callout's title into its first paragraph, so the title couldn't be told from a first
// line. Without it, `> [!NOTE] Title` stays a quote that opens with a `[!NOTE]` span and writes back unchanged.
const noAlert = defineComarkPlugin(() => ({ name: "alert" }));

/** The prop on a component written `:name{props}` alone on its line, which Comark reads like an empty `::name`. */
export const SHORTHAND = "data-comark-editor-shorthand";

function markShorthands(tokens: Token[]) {
  for (const token of tokens) {
    if (token.type === "mdc_block_shorthand" || token.type === "mdc_block_shorthand_open")
      token.attrSet(SHORTHAND, "");
    if (token.children) markShorthands(token.children);
  }
}

const shorthands = defineComarkPlugin(() => ({
  name: "editor-shorthands",
  // SAFETY: Comark parses with markdown-exit, whose tokens have this shape; it types them as unknown.
  markdownItPost: (state) => markShorthands(state.tokens as Token[]),
}));

/** The prop on a list item whose first paragraph a page shows without its `<p>`. */
export const TIGHT = "data-comark-editor-tight";

// The blocks a tight item can hold after its text, as Comark's tree builder has them.
const tightBlocks = new Set([
  "bullet_list_open",
  "ordered_list_open",
  "fence",
  "code_block",
  "blockquote_open",
  "table_open",
]);

/**
 * Whether the item that opens at `at` is in a tight list, by the rule Comark's tree builder unwraps its paragraph
 * with. One answer holds for the whole list, so `known` keeps it for the other items.
 */
function isTight(tokens: Token[], at: number, known: Map<Token, boolean>) {
  const item = tokens[at]!;
  const cached = known.get(item);
  if (cached !== undefined) return cached;
  let list = at - 1;
  while (list > 0 && (tokens[list]!.level !== item.level - 1 || tokens[list]!.nesting !== 1))
    list--;
  const { level } = tokens[list]!;
  const items: Token[] = [];
  let tight = true;
  let first = false;
  let attributed = false;
  for (let index = list + 1; index < tokens.length; index++) {
    const token = tokens[index]!;
    if (token.level <= level) break;
    if (token.level === level + 1 && token.type === "list_item_open") {
      items.push(token);
      first = true;
      attributed = false;
    } else if (token.level === level + 2 && token.nesting !== -1) {
      if (token.type === "paragraph_open") {
        if (!first || !token.hidden) tight = false;
        attributed = Boolean(token.attrs?.length);
      } else if (!tightBlocks.has(token.type) || attributed) tight = false;
      first = false;
    }
  }
  for (const entry of items) known.set(entry, tight);
  return tight;
}

const tightItems = defineComarkPlugin(() => ({
  name: "editor-tight-items",
  markdownItPost(state) {
    // SAFETY: as for the shorthands.
    const tokens = state.tokens as Token[];
    const known = new Map<Token, boolean>();
    for (const [at, token] of tokens.entries()) {
      const next = tokens[at + 1];
      if (
        token.type === "list_item_open" &&
        next?.type === "paragraph_open" &&
        next.hidden &&
        isTight(tokens, at, known)
      )
        token.attrSet(TIGHT, "");
    }
  },
}));

/**
 * The syntax the codec reads beyond Comark's own: CriticMarkup, definition lists, footnotes, and emphasis next to CJK
 * punctuation. Each would otherwise reach the tree as text, or not at all, and be written back escaped or dropped.
 * It also marks the components written `:name` alone on their line, so they're written back that way, and
 * the list items a page shows without a paragraph.
 */
export const syntax = [
  noAlert(),
  critic(),
  substitutions(),
  deflist(),
  cjk(),
  footnoteMarkers(),
  linkDefinitions(),
  shorthands(),
  tightItems(),
  blockStarts(),
];
