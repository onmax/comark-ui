import type { ElementNode } from "comark";
import type { GrammarState } from "shiki/core";
import { defineComarkPlugin } from "comark";
import { childrenOf, codeBlocks, isElement } from "../../../shared/nodes.ts";
import { report, type Issue } from "../../../shared/issues.ts";

type Token = { content: string; color?: string; htmlStyle?: Record<string, string> };
/** A token as its span's `style`, empty for one with no color, and its text. */
type Span = readonly [style: string, text: string];
type Themes = { light: string; dark?: string };

/**
 * What the preset needs of a Shiki highlighter: a `HighlighterCore` from `shiki/core` fits it. A highlighter that also
 * returns `grammarState` and takes it back lets a fence that grows, as in a streamed reply, highlight only its new
 * lines. `getLoadedLanguages` tells the preset when a grammar loaded, since a block can embed another language, and
 * `getLanguage` tells the editor which grammars that replaced.
 */
export type ShikiHighlighter = {
  codeToTokens(
    code: string,
    options: { lang: string; themes: Themes; grammarState?: GrammarState },
  ): { tokens: Token[][]; grammarState?: GrammarState };
  getLoadedLanguages?(): readonly string[];
  getLanguage?(language: string): unknown;
};

/** One highlighted fence. `head` holds the lines before its last line break, and the state they end in. */
type Entry = {
  key: string;
  bucket: string;
  code: string;
  lines: Span[][];
  head?: { end: number; lines: Span[][]; state: GrammarState };
};

/** What one highlighter has highlighted, the newest last. */
type Store = {
  entries: Map<string, Entry>;
  /** The newest fence of each language and themes, which a longer one may continue. */
  growing: Map<string, Entry>;
  chars: number;
  languages: number;
  /** Buckets whose highlighter returned no grammar state, so a split would only add a call. */
  stateless: Set<string>;
};

const MAX_ENTRIES = 256;
// Lines take about 30 bytes per character of code, so this holds about 15 MB.
const MAX_CHARS = 500_000;
const stores = new WeakMap<object, Store>();

/** Shiki's tokens as what their spans need, which takes less memory and no work to draw again. */
const spansOf = (tokens: Token[][]): Span[][] =>
  tokens.map((line) =>
    line.map(({ content, color, htmlStyle }): Span => [
      htmlStyle
        ? Object.entries(htmlStyle)
            .map(([name, value]) => `${name}:${value}`)
            .join(";")
        : color
          ? `color:${color}`
          : "",
      content,
    ]),
  );

/** The last line break in `code`, where Shiki ends a line: `\n` or `\r\n`. */
function lastBreak(code: string) {
  const at = code.lastIndexOf("\n");
  if (at < 0) return undefined;
  return { start: code[at - 1] === "\r" ? at - 1 : at, end: at + 1 };
}

/**
 * Highlights `code` as `shiki.codeToTokens` would and remembers the result. A fence that only grew since the last one
 * of its language and themes tokenizes just its new lines, from the grammar state the earlier ones ended in.
 */
function highlight(shiki: ShikiHighlighter, language: string, themes: Themes, code: string) {
  let store = stores.get(shiki);
  if (!store) {
    store = {
      entries: new Map(),
      growing: new Map(),
      chars: 0,
      languages: 0,
      stateless: new Set(),
    };
    stores.set(shiki, store);
  }
  // A grammar that loads later can color what an earlier block embedded without it.
  const languages = shiki.getLoadedLanguages?.().length ?? 0;
  if (languages !== store.languages) {
    store.entries.clear();
    store.growing.clear();
    store.stateless.clear();
    store.chars = 0;
    store.languages = languages;
  }
  const bucket = `${language}\0${themes.light}\0${themes.dark ?? ""}`;
  const key = `${bucket}\0${code}`;
  const known = store.entries.get(key);
  if (known) {
    store.entries.delete(key);
    store.entries.set(key, known);
    return known.lines;
  }

  const options = { lang: language, themes };
  const grew = store.growing.get(bucket);
  const extended = grew !== undefined && code.startsWith(grew.code);
  // A fence that doesn't continue the last one is tokenized whole, so it costs one call, as before.
  const cut = extended && !store.stateless.has(bucket) ? lastBreak(code) : undefined;
  let head: Entry["head"];
  if (cut) {
    const old = grew?.head;
    if (old && cut.end === old.end) {
      head = old;
    } else {
      const from = old?.end ?? 0;
      const added = shiki.codeToTokens(code.slice(from, cut.start), {
        ...options,
        grammarState: old?.state,
      });
      if (added.grammarState) {
        head = {
          end: cut.end,
          lines: (old?.lines ?? []).concat(spansOf(added.tokens)),
          state: added.grammarState,
        };
      } else {
        store.stateless.add(bucket);
      }
    }
  }
  let lines: Span[][];
  if (head) {
    const rest = shiki.codeToTokens(code.slice(head.end), { ...options, grammarState: head.state });
    lines = head.lines.concat(spansOf(rest.tokens));
  } else {
    lines = spansOf(shiki.codeToTokens(code, options).tokens);
  }

  if (extended) forget(store, grew);
  if (code.length <= MAX_CHARS) {
    const entry: Entry = { key, bucket, code, lines, head };
    store.entries.set(key, entry);
    store.growing.set(bucket, entry);
    store.chars += code.length;
    for (const old of store.entries.values()) {
      if (store.entries.size <= MAX_ENTRIES && store.chars <= MAX_CHARS) break;
      forget(store, old);
    }
  }
  return lines;
}

function forget(store: Store, entry: Entry) {
  if (!store.entries.delete(entry.key)) return;
  store.chars -= entry.code.length;
  if (store.growing.get(entry.bucket) === entry) store.growing.delete(entry.bucket);
}

export type ShikiOptions = {
  /**
   * Your Shiki, with the fence's language loaded, or `undefined` to leave the block plain. Each parse calls it once for
   * each language of the blocks that fit the budget, all at the same time, so load each grammar once. Blocks past the
   * limits skip it and report a limit issue without checking whether the language is supported.
   */
  highlighter: (
    language: string,
  ) => ShikiHighlighter | undefined | Promise<ShikiHighlighter | undefined>;
  /** Theme names your highlighter has loaded. The dark one goes in `--shiki-dark`, which typeset and comark-code's styles follow. */
  themes: { light: string; dark?: string };
  /** How many code blocks a document highlights. The ones after show without colors. */
  maxBlocks?: number;
  /** How many characters of code a document highlights, over all its blocks. A block past it shows without colors. */
  maxSource?: number;
};

type Meta = { issues: string[]; issueRules: Record<string, string> };

/**
 * Highlights fenced code with the host's own Shiki, before comark-code reads the lines, within a document's limits, so
 * a host that renders other people's documents bounds the time Shiki spends. Each block past them is a `meta.issues`
 * entry. A grammar that fails leaves its block plain.
 */
export default defineComarkPlugin<ShikiOptions, Meta>((options) => ({
  name: "comark-ui-shiki",
  async post({ tree }) {
    const { highlighter, themes, maxBlocks = Infinity, maxSource = Infinity } = options!;
    const fences: {
      n: number;
      pre: ElementNode;
      code: ElementNode;
      language: string;
      text: string;
    }[] = [];
    for (const [n, pre] of codeBlocks(tree.nodes).entries()) {
      const code = childrenOf(pre)[0];
      // SAFETY: Comark writes a fence's language as a string.
      const language = pre[1].language as string | undefined;
      if (!language || !isElement(code) || code[0] !== "code") continue;
      const [text, ...rest] = childrenOf(code);
      if (text === undefined || Array.isArray(text) || rest.length) continue;
      fences.push({ n, pre, code, language, text });
    }

    const loaded = new Map<string, Promise<ShikiHighlighter | undefined>>();
    const load = (language: string) => {
      let shiki = loaded.get(language);
      if (!shiki) {
        shiki = (async () => highlighter(language))().catch(() => undefined);
        loaded.set(language, shiki);
      }
      return shiki;
    };
    // Every grammar loads before the first block is highlighted, since one that loads between two blocks makes
    // `highlight` forget the document so far. It stops at the first block that may not fit, whose language may never
    // be asked for.
    let ahead = 0;
    for (const [index, { language, text }] of fences.entries()) {
      ahead += text.length;
      if (index >= maxBlocks || ahead > maxSource) break;
      void load(language);
    }
    await Promise.all(loaded.values());

    const issues: Issue[] = [];
    let drawn = 0;
    let source = 0;
    for (const { n, pre, code, language, text } of fences) {
      const why: [string, string] | undefined =
        drawn >= maxBlocks
          ? [
              "comark/shiki/too-many-blocks",
              `a document highlights at most ${maxBlocks} code blocks. Move it to another document`,
            ]
          : source >= maxSource || source + text.length > maxSource
            ? [
                "comark/shiki/source-too-long",
                `a document highlights at most ${maxSource} characters of code. Shorten it or move it to another document`,
              ]
            : undefined;
      if (why) {
        issues.push({
          rule: why[0],
          message: `Code block ${n + 1} shows without colors, because ${why[1]}.`,
        });
        continue;
      }

      const shiki = await load(language);
      if (!shiki) continue;

      let lines: Span[][];
      try {
        lines = highlight(shiki, language, themes, text);
      } catch {
        continue;
      }
      drawn++;
      source += text.length;
      code.length = 2;
      for (const line of lines) {
        if (code.length > 2) code.push("\n");
        // New nodes each time, since a later plugin may change them.
        const row: ElementNode = ["span", { class: "line" }];
        for (const [style, content] of line)
          row.push(style ? ["span", { style }, content] : content);
        code.push(row);
      }
      // SAFETY: Comark writes a fence's class as a string.
      pre[1].class = ["shiki", pre[1].class as string | undefined].filter(Boolean).join(" ");
    }
    if (!issues.length) return;
    report(tree.meta, issues);
  },
}));
