import { Extension } from "@tiptap/core";
import { Fragment, type Node, Slice } from "@tiptap/pm/model";
import {
  AllSelection,
  Plugin,
  PluginKey,
  Selection,
  type SelectionBookmark,
} from "@tiptap/pm/state";
import { openMarkdown, type PageParser, readFrontmatter } from "./markdown.ts";

export interface MarkdownPasteOptions extends PageParser {
  /**
   * Takes the frontmatter when a paste replaces the whole document: its `---` block as written and the fields it
   * holds. Without it, or when the paste lands beside other text, the frontmatter goes in as a YAML code block.
   */
  onFrontmatter?: (source: string, fields: Record<string, unknown>) => void;
}

/** Where each paste still being read goes, kept in place while the document changes around it. */
const pasteKey = new PluginKey<Map<object, SelectionBookmark>>("comarkPaste");

// Marks inside a line, such as `**bold**`, are left to Tiptap's own paste rules, so plain text keeps its line breaks.
const MARKDOWN =
  /^(?: {0,3}(?:#{1,6} |> |```|~~~|(?:---|\*\*\*|___)[ \t]*$|::+[a-z]|:[a-z][\w-]*(?:\[|\{))|[ \t]*(?:[-*+]|\d+[.)]) +\S|[ \t]*\|.+\|[ \t]*$)|!?\[[^\]\n]*\]\([^)\s]+\)/m;
// A table can omit either outer pipe, so also recognize its delimiter row.
const TABLE_DELIMITER = /^[ \t]*(?:\|[ \t]*)?:?-+:?(?:[ \t]*\|[ \t]*:?-+:?)+(?:[ \t]*\|)?[ \t]*$/m;
const FRONTMATTER = /^---[ \t]*\n[\s\S]*?\n---[ \t]*(?:\n|$)/;
// Preserve unrepresentable YAML as code when it has a key. Two rules around prose are Markdown.
// Numbered items with colons can also parse as a YAML mapping.
const ORDERED_START = /^---[ \t]*\n(?:[ \t]*\n)*\d+[.)][ \t]/;
// A fence anywhere or an opening heading separated by blank lines indicates Markdown, even if later prose looks like a key.
const FENCE = /^ {0,3}(?:```|~~~)/m;
const HEADING_START = /^---[ \t]*\n(?:[ \t]*\n)* {0,3}#{1,6}[ \t][^\n]*\n[ \t]*\n/;
const YAML_KEY = /^(?!\d+[.)][ \t])(?:[\p{L}\p{N}_][^\n:]*|"[^"\n]+"|'[^'\n]+'):(?:[ \t]|$)/mu;
// Code editors and notes apps copy plain source as HTML too: styled `div`s, `p`s and `span`s around it.
const FORMATTED =
  "[data-pm-slice], h1, h2, h3, h4, h5, h6, ul, ol, table, blockquote, pre, hr, a, img, strong, b, em, i, code";

function markdownOf({ clipboardData }: ClipboardEvent) {
  const text = clipboardData?.getData("text/plain").replace(/\r\n?/g, "\n") ?? "";
  if (!clipboardData || !text || clipboardData.files.length) return;
  // Tiptap makes a code block of any language copied from VS Code, even ordinary Markdown prose.
  const code = clipboardData.getData("vscode-editor-data");
  if (code) return /"mode"\s*:\s*"(?:markdown|mdx|mdc)"/.test(code) ? text : undefined;
  if (!MARKDOWN.test(text) && !TABLE_DELIMITER.test(text)) return;
  const html = clipboardData.getData("text/html");
  if (html && new DOMParser().parseFromString(html, "text/html").querySelector(FORMATTED)) return;
  return text;
}

function replacesDocument(at: Selection) {
  return (
    at instanceof AllSelection ||
    (at.$from.depth === 1 &&
      at.$to.depth === 1 &&
      (!at.empty || at.$from.parent.type.name === "paragraph") &&
      at.from === 1 &&
      at.to === at.$from.doc.content.size - 1)
  );
}

/** Opens the ends of a paste, so text pasted into a line joins it and a list pasted into the same kind of list adds to it. */
function sliceOf(content: Fragment, { $from }: Selection) {
  const list = $from.depth > 2 && $from.node(-2).type;
  if (content.childCount === 1 && content.firstChild?.type === list) return Slice.maxOpen(content);
  const open = (node: Node | null) => (node?.type.name === "paragraph" ? 1 : 0);
  return new Slice(content, open(content.firstChild), open(content.lastChild));
}

/**
 * Turns pasted Markdown source into the blocks it stands for. Pasting without formatting (Shift) keeps the source, and
 * so does a code block.
 */
export const MarkdownPaste = Extension.create<
  MarkdownPasteOptions & { storeFrontmatter?: boolean }
>({
  name: "comarkPaste",
  // Before Link consumes URLs over selections and CodeBlock consumes VS Code source.
  priority: 1100,
  // Only the standalone binding owns the fields. A room stores them outside its document.
  addGlobalAttributes() {
    return this.options.storeFrontmatter
      ? [{ types: ["doc"], attributes: { frontmatter: { default: {}, rendered: false } } }]
      : [];
  },
  addProseMirrorPlugins() {
    const { onFrontmatter, storeFrontmatter, ...page } = this.options;
    let shift = false;
    return [
      new Plugin<Map<object, SelectionBookmark>>({
        key: pasteKey,
        state: {
          init: () => new Map(),
          apply(tr, pending, state) {
            if (tr.getMeta("comarkReload")) return new Map();
            const change:
              | { add?: [object, SelectionBookmark]; remove?: object; whole?: boolean }
              | undefined = tr.getMeta(pasteKey);
            if (!change && !(pending.size && tr.docChanged)) return pending;
            const { selection } = state;
            if (
              !change &&
              replacesDocument(selection) &&
              (tr.getMeta("paste") ||
                (!selection.empty &&
                  tr.mapping.mapResult(selection.from, 1).deleted &&
                  tr.mapping.mapResult(selection.to, -1).deleted))
            )
              return new Map();
            const next = new Map<object, SelectionBookmark>();
            // A whole-document paste supersedes every pending target, including cursors.
            for (const [id, place] of pending) {
              if (change?.whole) break;
              const mapped = place.map(tr.mapping);
              // A replacement can leave the bookmark around the newly typed text.
              // AllSelection always expands to include every edit.
              const selected = place.resolve(tr.before);
              if (
                change?.add &&
                !selected.empty &&
                selected.from === state.selection.from &&
                selected.to === state.selection.to
              )
                continue;
              if (selected instanceof AllSelection) {
                if (!tr.before.eq(tr.doc)) continue;
              } else if (selected.empty) {
                if (tr.mapping.mapResult(selected.from).deletedAcross) continue;
              } else if (
                (tr.mapping.mapResult(selected.from, 1).deleted &&
                  tr.mapping.mapResult(selected.to, -1).deleted) ||
                !selected.content().eq(mapped.resolve(tr.doc).content())
              )
                continue;
              next.set(id, mapped);
            }
            if (change?.add) next.set(...change.add);
            if (change?.remove) next.delete(change.remove);
            return next;
          },
        },
        props: {
          handleDOMEvents: {
            keydown: (_view, event) => void (shift = event.shiftKey),
            blur: () => void (shift = false),
            keyup: (_view, event) => void (shift = event.shiftKey),
          },
          handlePaste(view, event, pasted) {
            const { selection } = view.state;
            if (
              shift &&
              event.clipboardData?.getData("text/plain") &&
              !event.clipboardData.files.length
            ) {
              view.dispatch(
                view.state.tr
                  .replaceSelection(pasted)
                  .setMeta("paste", true)
                  .setMeta("preventAutolink", true)
                  .scrollIntoView(),
              );
              return true;
            }
            const text =
              shift || selection.$from.parent.type.spec.code || selection.ranges.length > 1
                ? undefined
                : markdownOf(event);
            if (text === undefined) return false;

            const candidate = FRONTMATTER.exec(text)?.[0];
            const frontmatter = candidate ? readFrontmatter(text) : undefined;
            const head =
              candidate &&
              !ORDERED_START.test(candidate) &&
              (frontmatter?.kind === "kept" ||
                (!FENCE.test(candidate) &&
                  !HEADING_START.test(candidate) &&
                  YAML_KEY.test(candidate)))
                ? candidate
                : undefined;
            const body = text.slice(head?.length ?? 0);
            const startedWhole = replacesDocument(selection);
            const id = {};
            view.dispatch(
              view.state.tr.setMeta(pasteKey, {
                add: [id, selection.getBookmark()],
                whole: startedWhole,
              }),
            );

            const insert = (read?: Fragment) => {
              const place = pasteKey.getState(view.state)?.get(id);
              if (view.isDestroyed || !view.editable || !place) return;
              const { tr, doc, schema, selection: current } = view.state;
              const at = place.resolve(doc);
              const whole = startedWhole && replacesDocument(at);
              let content = read;
              // Paragraphs lose adjacent lines and repeated blank lines when saved.
              if (!content && body) {
                const literal =
                  body.includes("\n") && schema.nodes.codeBlock
                    ? schema.nodes.codeBlock.create({ language: "markdown" }, schema.text(body))
                    : schema.nodes.paragraph!.create(null, schema.text(body));
                content = Fragment.from(literal);
              }
              content ??= Fragment.empty;
              if (head) {
                if (whole && frontmatter?.kind === "kept" && (storeFrontmatter || onFrontmatter)) {
                  if (storeFrontmatter) tr.setDocAttribute("frontmatter", frontmatter.fields);
                  else onFrontmatter?.(head, frontmatter.fields);
                } else {
                  const yaml = head.trimEnd().split("\n").slice(1, -1).join("\n");
                  const block = schema.nodes.codeBlock
                    ? schema.nodes.codeBlock.create({ language: "yaml" }, schema.text(yaml))
                    : schema.nodes.paragraph!.create(null, schema.text(head.trimEnd()));
                  content = Fragment.from(block).append(content);
                }
              }
              if (whole) {
                tr.setSelection(new AllSelection(tr.doc)).replaceSelection(
                  new Slice(content, 0, 0),
                );
              } else {
                tr.setSelection(at).replaceSelection(sliceOf(content, at));
              }
              if (current.eq(at)) tr.scrollIntoView();
              else tr.setSelection(current.map(tr.doc, tr.mapping));
              view.dispatch(
                tr
                  .setMeta(pasteKey, { remove: id })
                  .setMeta("paste", true)
                  .setMeta("preventAutolink", true),
              );
            };
            // The line break keeps Comark from reading a document that opens with a rule as frontmatter.
            void openMarkdown(`\n${body}`, page)
              .then(({ read, check }) => {
                if (!check.editable) return;
                // The host can disable individual StarterKit nodes and marks.
                const doc = view.state.schema.nodeFromJSON(read.doc);
                doc.check();
                return doc.content;
              })
              .then(insert, () => insert());
            return true;
          },
        },
      }),
    ];
  },
});
