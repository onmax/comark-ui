import type { Node } from "comark";
import { defineComarkPlugin } from "comark";
import { addRule, SPAN, type MarkdownExit, type StateInline } from "../../../shared/markdown-it.ts";
import { walk } from "../../../shared/nodes.ts";
import { isString } from "../../../shared/text.ts";

// Ported from markdown-it-mark and markdown-it-sup (MIT, Vitaly Puzrin and Alex Kocharin), which ship no types.
// Comark has no `mark_open` in its table, so a mark is its generic span; it already builds `sup_open`.

const EQUALS = 0x3d;
const CARET = 0x5e;
const BRACKET = 0x5b;
const BACKSLASH = 0x5c;
const MARK_CLOSE = `${SPAN}_close`;

/** Pushes each `==` as a text token and a delimiter, which `pairMarks` turns into tags once the line is read. */
function mark(state: StateInline, silent: boolean) {
  if (silent || state.src.charCodeAt(state.pos) !== EQUALS) return false;
  const scanned = state.scanDelims(state.pos, true);
  let length = scanned.length;
  if (length < 2) return false;
  if (length % 2) {
    state.push("text", "", 0).content = "=";
    length--;
  }
  for (let i = 0; i < length; i += 2) {
    state.push("text", "", 0).content = "==";
    if (!scanned.can_open && !scanned.can_close) continue;
    state.delimiters.push({
      marker: EQUALS,
      // Not emphasis's rule of 3.
      length: 0,
      token: state.tokens.length - 1,
      end: -1,
      open: scanned.can_open,
      close: scanned.can_close,
    });
  }
  state.pos += scanned.length;
  return true;
}

function pairMarks(state: StateInline, delimiters: StateInline["delimiters"]) {
  const lone: number[] = [];
  for (const start of delimiters) {
    if (start.marker !== EQUALS || start.end === -1) continue;
    const end = delimiters[start.end];
    const open = end && state.tokens[start.token];
    const close = end && state.tokens[end.token];
    if (!end || !open || !close) continue;
    Object.assign(open, {
      type: `${SPAN}_open`,
      tag: "mark",
      nesting: 1,
      markup: "==",
      content: "",
    });
    Object.assign(close, {
      type: MARK_CLOSE,
      tag: "mark",
      nesting: -1,
      markup: "==",
      content: "",
    });
    const before = state.tokens[end.token - 1];
    if (before?.type === "text" && before.content === "=") lone.push(end.token - 1);
  }
  // An odd run such as `=====` splits into `=`, `==`, `==`; its lone `=` moves after the closing tags.
  for (let i = lone.pop(); i !== undefined; i = lone.pop()) {
    let j = i + 1;
    // Other plugins' spans close with the same type, but only a mark's has this markup.
    while (state.tokens[j]?.type === MARK_CLOSE && state.tokens[j]?.markup === "==") j++;
    j--;
    const [a, b] = [state.tokens[i], state.tokens[j]];
    if (i !== j && a && b) [state.tokens[i], state.tokens[j]] = [b, a];
  }
}

function pairAll(state: StateInline) {
  pairMarks(state, state.delimiters);
  for (const meta of state.tokens_meta) if (meta?.delimiters) pairMarks(state, meta.delimiters);
}

function restoreUnresolvedFootnoteRefs(state: {
  tree: { nodes: Node[] };
  footnote?: Map<string, unknown>;
}) {
  const definitions = state.footnote;
  walk(state.tree.nodes, (node) => {
    // Highlighted code is spans too, and `[^1]` in it already has its brackets.
    if (node[0] === "pre" || node[0] === "code") return false;
    const label = node[2];
    if (
      node[0] === "span" &&
      node.length === 3 &&
      isString(label) &&
      /^\^[^\s\]^]+$/.test(label) &&
      !definitions?.has(label.slice(1))
    )
      return `[${label}]`;
  });
}

// The same as markdown's escapable characters, plus a space.
const UNESCAPE = /\\([ \\!"#$%&'()*+,./:;<=>?@[\]^_`{|}~-])/g;

/**
 * `[^1]` is a footnote reference, here or in a footnotes plugin, not the start of a superscript. The link/reference
 * rule may consume `[` before this rule runs, so this inspects the pending text and most recently emitted token as well
 * as the raw source. Reading the pending text joins all of it, so only a caret that closes gets here.
 */
function followsBracket(state: StateInline, start: number) {
  const previous = state.tokens[state.tokens.length - 1];
  // SAFETY: Comark's inline state exposes the pending text at runtime but omits it from its type.
  const pending = (state as StateInline & { pending?: string }).pending;
  return (
    state.src.charCodeAt(start - 1) === BRACKET ||
    pending?.endsWith("[") ||
    (previous?.type === "text" && previous.content.endsWith("["))
  );
}

function superscript(state: StateInline, silent: boolean) {
  const max = state.posMax;
  const start = state.pos;
  if (state.src.charCodeAt(start) !== CARET || silent || start + 2 >= max) return false;
  state.pos = start + 1;
  let found = false;
  let checked = state.pos;
  scan: while (state.pos < max) {
    if (state.src.charCodeAt(state.pos) === CARET) {
      found = true;
      break;
    }
    state.md.inline.skipToken(state);
    // No unescaped whitespace inside. Checked per token, so a lone `^` doesn't read the rest of the paragraph.
    for (; checked < state.pos; checked++) {
      if (state.src.charCodeAt(checked) === BACKSLASH) checked++;
      else if (/\s/.test(state.src.charAt(checked))) break scan;
    }
  }
  const content = state.src.slice(start + 1, state.pos);
  if (!found || !content || followsBracket(state, start)) {
    state.pos = start;
    return false;
  }
  state.push("sup_open", "sup", 1).markup = "^";
  state.push("text", "", 0).content = content.replace(UNESCAPE, "$1");
  state.push("sup_close", "sup", -1).markup = "^";
  state.pos += 1;
  state.posMax = max;
  return true;
}

// At module level, so every parse reuses Comark's cached parser.
const markdownIt = (md: MarkdownExit) => {
  addRule(md.inline.ruler, "before", ["emphasis"], "mark", mark);
  addRule(md.inline.ruler2, "before", ["emphasis"], "mark", pairAll);
  addRule(md.inline.ruler, "after", ["emphasis"], "sup", superscript);
};

/** `==highlighted text==` as `<mark>`, and `^superscript^` as `<sup>`. */
export default defineComarkPlugin(() => ({
  name: "comark-mark",
  markdownItPlugins: [markdownIt],
  post: restoreUnresolvedFootnoteRefs,
}));
