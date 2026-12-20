import type { Node } from "comark";
import { defineComarkPlugin } from "comark";

export interface ReadingTimeOptions {
  /** How many words a reader reads a minute. Default 200. */
  wordsPerMinute?: number;
}

export interface ReadingTime {
  /** The words in the document's text, outside code blocks. Each CJK character counts as one. */
  words: number;
  /** `words` over the reading speed, rounded up. 0 for a document with no words. */
  minutes: number;
}

export type ReadingTimeMeta = { readingTime: ReadingTime };

// Chinese, Japanese, and Korean are written without spaces between words, so each character counts as one.
const CJK = String.raw`\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}`;
// Start other words at a letter or digit and keep punctuation inside the word until a space or CJK character.
const WORD = new RegExp(String.raw`[${CJK}]|[\p{L}\p{N}][^\s${CJK}]*`, "gu");
const RAW_CODE = new Set(["pre", "script", "style", "textarea"]);

/** Counts the words in a text: each CJK character, plus each run of other letters and digits between spaces. */
export function countWords(text: string) {
  let words = 0;
  while (WORD.test(text)) words++;
  return words;
}

/** Count each text node separately so words in adjacent blocks stay apart. */
function countNodes(nodes: Node[]) {
  let words = 0;
  for (const node of nodes) {
    if (!Array.isArray(node)) words += countWords(node);
    else if (node[0] !== null && !RAW_CODE.has(node[0].toLowerCase())) {
      const [, , ...children] = node;
      words += countNodes(children);
    }
  }
  return words;
}

/** Writes how long a document takes to read to `meta.readingTime`, as `{ words, minutes }`, leaving code blocks out. */
export default defineComarkPlugin<ReadingTimeOptions, ReadingTimeMeta>((options = {}) => ({
  name: "comark-reading-time",
  post(state) {
    const speed = options.wordsPerMinute ?? 200;
    const words = countNodes(state.tree.nodes);
    state.tree.meta.readingTime = { words, minutes: Math.ceil(words / (speed > 0 ? speed : 200)) };
  },
}));
