import type { AnyExtension, Editor, EditorOptions, NodeViewRenderer } from "@tiptap/core";
import type { ComponentInfo } from "./component-model.ts";
import { ComarkKit, type ComarkKitOptions } from "./kit.ts";
import { checkMarkdown, fromMarkdown, type PageParser, toMarkdown } from "./markdown.ts";

/**
 * What a framework gives `bindEditor`, besides the options of its hook. The binding owns when the document is read,
 * saved and reloaded; the framework owns the `Editor` class and how its state is observed.
 */
export interface EditorBindingOptions<Icon, Instance extends Editor> extends PageParser {
  /** Added after ComarkKit, such as a placeholder. */
  extensions?: AnyExtension[];
  kit?: ComarkKitOptions;
  /** What the component view shows for each component name, or `false` to draw components as bare elements. */
  components?: Record<string, ComponentInfo<Icon>> | false;
  /** The framework's component view for these components. A `componentView` in `kit` replaces it. */
  view: (components: Record<string, ComponentInfo<Icon>>) => NodeViewRenderer;
  /** Makes the editor with the framework's `Editor` class. */
  create: (options: Partial<EditorOptions>) => Instance;
  /** The Markdown the editor saved. */
  write: (markdown: string) => void;
  /** `editor`, `editable` or `frontmatter` changed. */
  change: () => void;
}

export interface EditorBinding<Instance extends Editor> {
  readonly editor: Instance | undefined;
  /** False for a document the editor can't save unchanged (see `checkMarkdown`), which opens read-only. */
  readonly editable: boolean;
  /** The document's frontmatter, which the editor keeps beside the text and writes back on each save. */
  readonly frontmatter: Record<string, unknown>;
  /** Shows `markdown`, unless it is what the editor wrote last, which the editor already has with its cursor. */
  sync(markdown: string): void;
  /** Destroys the editor and drops every load and save still running. */
  destroy(): void;
}

/**
 * A Tiptap editor bound to a Markdown string, whatever framework observes it: an edit writes the Markdown back, and a
 * change from outside reloads the editor. Each framework's hook is this plus its own reactive state.
 */
export function bindEditor<Icon, Instance extends Editor>(
  options: EditorBindingOptions<Icon, Instance>,
): EditorBinding<Instance> {
  let editor: Instance | undefined;
  let editable = false;
  let frontmatter: Record<string, unknown> = {};
  let destroyed = false;
  // What this editor last wrote, so a sync doesn't read its own save back and move the cursor.
  let written: string | undefined;
  let loads = 0;
  let saves = 0;

  async function save(current: Instance) {
    const run = ++saves;
    const next = await toMarkdown(current.getJSON(), { frontmatter });
    if (run !== saves || destroyed) return;
    written = next;
    options.write(next);
  }

  async function load(source: string) {
    const run = ++loads;
    ++saves; // An external load supersedes serialization of the previous editor state.
    const page = {
      plugins: options.plugins,
      registerDefaultPlugins: options.registerDefaultPlugins,
    };
    const [check, read] = await Promise.all([
      checkMarkdown(source, page),
      fromMarkdown(source, page),
    ]);
    if (run !== loads || destroyed) return;
    frontmatter = read.frontmatter;
    editable = check.editable;
    if (editor) {
      editor.commands.setContent(read.doc, { emitUpdate: false });
      editor.setEditable(check.editable, false);
    } else {
      const { components = {} } = options;
      const instance = options.create({
        extensions: [
          ComarkKit.configure({
            componentView: components === false ? undefined : options.view(components),
            ...options.kit,
          }),
          ...(options.extensions ?? []),
        ],
        content: read.doc,
        editable: check.editable,
        onUpdate: () => void save(instance),
      });
      editor = instance;
    }
    options.change();
  }

  return {
    get editor() {
      return editor;
    },
    get editable() {
      return editable;
    },
    get frontmatter() {
      return frontmatter;
    },
    sync(markdown) {
      if (markdown !== written && !destroyed) void load(markdown);
    },
    destroy() {
      destroyed = true;
      editor?.destroy();
    },
  };
}
