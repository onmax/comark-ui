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

function codeBlocks(doc: ProseMirrorNode) {
  const blocks: { node: ProseMirrorNode; pos: number }[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "codeBlock") blocks.push({ node, pos });
    return !node.isTextblock;
  });
  return blocks;
}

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
    const ready = new Map<string, ShikiHighlighter>();
    const asked = new Set<string>();

    /** The decorations that color the code block at `pos`, none while its language loads. */
    const colors = (node: ProseMirrorNode, pos: number) => {
      const language = languageOf(node);
      const shiki = language ? ready.get(language) : undefined;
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
     * Colors only the blocks `tr` changed. ProseMirror shares the nodes a transaction leaves alone, so a block that is
     * the same object where the old one maps to keeps its colors. Not when it moved into or out of a quote or list:
     * mapping drops its `shiki` class then.
     */
    const recolor = (tr: Transaction, previous: DecorationSet) => {
      const kept = new Set<number>();
      const stale: Decoration[] = [];
      for (const { node, pos } of codeBlocks(tr.before)) {
        const at = tr.mapping.mapResult(pos);
        if (
          !at.deletedAfter &&
          tr.doc.nodeAt(at.pos) === node &&
          tr.doc.resolve(at.pos).depth === tr.before.resolve(pos).depth
        ) {
          kept.add(at.pos);
          continue;
        }
        const end = pos + node.nodeSize;
        // `find` also returns what only touches the range, such as the next block's decoration.
        stale.push(...previous.find(pos, end).filter(({ from, to }) => from >= pos && to <= end));
      }
      const fresh = codeBlocks(tr.doc).filter(({ pos }) => !kept.has(pos));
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
            if (tr.getMeta(codeHighlightKey)) return decorate(tr.doc);
            return tr.docChanged ? recolor(tr, previous) : previous;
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
                  ready.set(language, shiki);
                  view.dispatch(view.state.tr.setMeta(codeHighlightKey, true));
                })
                .catch(() => {});
            }
          };
          load();
          return { update: load };
        },
      }),
    ];
  },
});
