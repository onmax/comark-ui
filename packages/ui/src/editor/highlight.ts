import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { shikiDark } from "../../../../shared/shiki.ts";
import { addStyles } from "../../../../shared/styles.ts";
import type { ShikiHighlighter, ShikiOptions } from "../shiki.ts";

/** The preset's `shiki` option: the editor colors code with the same highlighter and themes as the page. */
export type CodeHighlightOptions = Pick<ShikiOptions, "highlighter" | "themes">;

export const codeHighlightKey = new PluginKey<DecorationSet>("comarkCodeHighlight");

/** The language a code block's `language` attribute names: its first word, as the preset reads a fence's. */
const languageOf = (node: ProseMirrorNode) =>
  String(node.attrs.language ?? "")
    .trim()
    .split(/\s/, 1)[0];

function codeBlocks(doc: ProseMirrorNode, from = 0, to = doc.content.size) {
  const blocks: { node: ProseMirrorNode; pos: number }[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.name === "codeBlock") blocks.push({ node, pos });
    return !node.isTextblock;
  });
  return blocks;
}

/** How much of the document's start and end no step of `tr` touched, in positions. */
function untouched(tr: Transaction) {
  let start = tr.before.content.size;
  let end = start;
  for (const [index, step] of tr.steps.entries()) {
    const { size } = tr.docs[index]!.content;
    let moves = false;
    step.getMap().forEach((from, to) => {
      moves = true;
      start = Math.min(start, from);
      end = Math.min(end, size - to);
    });
    // A step that sets an attribute or a mark has an empty map, so it doesn't say where it was.
    if (!moves) return { start: 0, end: 0 };
  }
  return { start, end };
}

/** The decorations of the code block at `pos`. `find` also returns what only touches it, such as the next block's. */
const colorsOf = (decorations: DecorationSet, node: ProseMirrorNode, pos: number) => {
  const end = pos + node.nodeSize;
  return decorations.find(pos, end).filter(({ from, to }) => from >= pos && to <= end);
};

function styleOf(token: { color?: string; htmlStyle?: Record<string, string> }) {
  const style = token.htmlStyle ?? (token.color ? { color: token.color } : {});
  return Object.entries(style)
    .map(([name, value]) => `${name}:${value}`)
    .join(";");
}

/**
 * Colors the editor's code blocks with the page's Shiki, as decorations, so the document and its Markdown stay plain
 * and a collaborative room never sees the colors. A language loads the first time a block uses it. One the highlighter
 * doesn't have, or whose grammar fails, stays plain until the editor is created again, rather than retry on each key.
 */
export const CodeHighlight = Extension.create<CodeHighlightOptions>({
  name: "comarkCodeHighlight",
  addOptions: () => ({
    highlighter: () => undefined,
    themes: { light: "" },
  }),
  addProseMirrorPlugins() {
    const { highlighter, themes } = this.options;
    const ready = new Map<string, { shiki: ShikiHighlighter; grammar?: unknown }>();
    const asked = new Set<string>();

    /** The decorations that color the code block at `pos`, none while its language loads. */
    const colors = (node: ProseMirrorNode, pos: number) => {
      const language = languageOf(node);
      const shiki = language ? ready.get(language)?.shiki : undefined;
      if (!shiki) return [];
      let tokens;
      try {
        ({ tokens } = shiki.codeToTokens(node.textContent, { lang: language, themes }));
      } catch {
        return [];
      }
      const decorations = [Decoration.node(pos, pos + node.nodeSize, { class: "shiki" })];
      let from = pos + 1;
      for (const line of tokens) {
        for (const token of line) {
          const style = styleOf(token);
          if (style)
            decorations.push(Decoration.inline(from, from + token.content.length, { style }));
          from += token.content.length;
        }
        from += 1;
      }
      return decorations;
    };

    const decorate = (doc: ProseMirrorNode) =>
      DecorationSet.create(
        doc,
        codeBlocks(doc).flatMap(({ node, pos }) => colors(node, pos)),
      );

    /**
     * The languages whose grammar is new since the last call. Shiki also replaces the grammar of a language that embeds
     * the one that loaded, such as Markdown's. A highlighter that can't tell has all of them colored again.
     */
    const reloaded = () => {
      const languages = new Set<string>();
      for (const [language, entry] of ready) {
        let grammar;
        try {
          grammar = entry.shiki.getLanguage?.(language);
        } catch {
          // Shiki throws for `text`, which has no grammar.
        }
        if (grammar && grammar === entry.grammar) continue;
        entry.grammar = grammar;
        languages.add(language);
      }
      return languages;
    };

    /** Colors the blocks in `languages` again and leaves the others. */
    const repaint = (doc: ProseMirrorNode, previous: DecorationSet, languages: Set<string>) => {
      const blocks = codeBlocks(doc).filter(({ node }) => languages.has(languageOf(node)!));
      return previous.remove(blocks.flatMap(({ node, pos }) => colorsOf(previous, node, pos))).add(
        doc,
        blocks.flatMap(({ node, pos }) => colors(node, pos)),
      );
    };

    /**
     * Colors only the blocks `tr` changed. ProseMirror shares the nodes a transaction leaves alone, so a block that is
     * the same object where the old one maps to keeps its colors. Not when it moved into or out of a quote or list:
     * mapping drops its `shiki` class then.
     */
    const recolor = (tr: Transaction, previous: DecorationSet) => {
      const kept = new Set<number>();
      const stale: Decoration[] = [];
      const { start, end } = untouched(tr);
      for (const { node, pos } of codeBlocks(tr.before, start, tr.before.content.size - end)) {
        const at = tr.mapping.mapResult(pos);
        if (
          !at.deletedAfter &&
          tr.doc.nodeAt(at.pos) === node &&
          tr.doc.resolve(at.pos).depth === tr.before.resolve(pos).depth
        ) {
          kept.add(at.pos);
          continue;
        }
        stale.push(...colorsOf(previous, node, pos));
      }
      const fresh = codeBlocks(tr.doc, start, tr.doc.content.size - end).filter(
        ({ pos }) => !kept.has(pos),
      );
      return previous
        .remove(stale)
        .map(tr.mapping, tr.doc)
        .add(
          tr.doc,
          fresh.flatMap(({ node, pos }) => colors(node, pos)),
        );
    };

    return [
      new Plugin({
        key: codeHighlightKey,
        state: {
          init: (_, { doc }) => decorate(doc),
          apply(tr, previous) {
            const current = tr.docChanged ? recolor(tr, previous) : previous;
            // `true` colors the whole document again.
            const meta: Set<string> | true | undefined = tr.getMeta(codeHighlightKey);
            if (meta === true) return decorate(tr.doc);
            return meta ? repaint(tr.doc, current, meta) : current;
          },
        },
        props: { decorations: (state) => codeHighlightKey.getState(state) },
        view(view) {
          addStyles("editor-highlight", `@layer comark{${shikiDark}}`);
          const load = () => {
            for (const { node } of codeBlocks(view.state.doc)) {
              const language = languageOf(node);
              if (!language || asked.has(language)) continue;
              asked.add(language);
              void Promise.resolve()
                .then(() => highlighter(language))
                .then((shiki) => {
                  if (!shiki || view.isDestroyed) return;
                  ready.set(language, { shiki });
                  view.dispatch(view.state.tr.setMeta(codeHighlightKey, reloaded()));
                })
                .catch(() => {});
            }
          };
          load();
          return {
            update: (_, { doc }) => {
              if (doc !== view.state.doc) load();
            },
          };
        },
      }),
    ];
  },
});
