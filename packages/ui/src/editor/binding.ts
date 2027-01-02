import { history } from "@tiptap/pm/history";
import type { AnyExtension, Editor, EditorOptions, NodeViewRenderer } from "@tiptap/core";
import type { ComponentInfo } from "./component-model.ts";
import { ComarkKit, pageStarterKit, type ComarkKitOptions } from "./kit.ts";
import { MarkdownPaste } from "./paste.ts";
import { openMarkdown, type PageParser, writeDocument } from "./markdown.ts";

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
  /** Shows `markdown`, unless it is one the editor wrote and hasn't seen come back, which the editor already has with its cursor. */
  sync(markdown: string): void;
  /** Destroys the editor and drops every load and save still running. */
  destroy(): void;
}

/**
 * The Markdown an editor wrote that its parent hasn't handed back yet, oldest first. A parent can answer late, and
 * after more edits, so any value on the list is an echo and not a change from outside: loading it would take the
 * newer text away. A value that isn't on the list is a change from outside, and it clears the list.
 */
export class Echoes {
  private pending: string[] = [];

  wrote(markdown: string) {
    this.pending.push(markdown);
    // A parent that never hands the Markdown back would fill the list with whole documents.
    if (this.pending.length > 16) this.pending.shift();
  }

  /** Whether `markdown` is an echo. It and the older ones come off the list, since parents may skip values. */
  seen(markdown: string) {
    const at = this.pending.indexOf(markdown);
    if (at >= 0) this.pending.splice(0, at + 1);
    else this.pending.length = 0;
    return at >= 0;
  }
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
  // What this editor wrote and its parent hasn't handed back, so a sync doesn't read its own saves back and move the cursor.
  const echoes = new Echoes();
  let loads = 0;
  let loading = false;
  let saves = 0;

  let saving = false;
  let queued: (() => Promise<void>) | undefined;

  // One save runs at a time. The edits that arrive meanwhile share the one after it, which writes the last of them.
  function save(current: Instance) {
    const run = ++saves;
    const { doc } = current.state;
    const fields = frontmatter;
    queued = async () => {
      const next = await writeDocument(doc, fields);
      if (run !== saves || destroyed) return;
      echoes.wrote(next);
      options.write(next);
    };
    if (!saving) void runQueued();
  }

  async function runQueued() {
    const run = queued;
    if (!run) return;
    queued = undefined;
    saving = true;
    try {
      await run();
    } finally {
      saving = false;
      void runQueued();
    }
  }

  async function load(source: string) {
    const run = ++loads;
    loading = true;
    // A paste can finish and start a fresh save while the replacement is being parsed.
    editor?.commands.setMeta("comarkReload", true);
    // An external load supersedes serialization of the previous editor state.
    ++saves;
    queued = undefined;
    const page = {
      plugins: options.plugins,
      registerDefaultPlugins: options.registerDefaultPlugins,
    };
    const { read, check } = await openMarkdown(source, page).catch((error) => {
      if (run === loads) loading = false;
      throw error;
    });
    if (run !== loads || destroyed) return;
    loading = false;
    frontmatter = read.frontmatter;
    editable = check.editable;
    if (editor) {
      editor
        .chain()
        .setContent(read.doc, { emitUpdate: false })
        .command(({ tr }) => {
          tr.setDocAttribute("frontmatter", frontmatter).setMeta("comarkReload", true);
          return true;
        })
        .run();
      // Reinitialize only history so undo cannot bring back the previous document or its fields.
      const { state } = editor;
      const key = history().spec.key;
      const historyPlugin = key?.get(state);
      if (key && historyPlugin) {
        // Vue mirrors editor state, so use Tiptap's APIs and preserve the original plugin order.
        editor.unregisterPlugin(key);
        editor.registerPlugin(historyPlugin, () => [...state.plugins]);
      }
      editor.setEditable(check.editable, false);
    } else {
      const { components = {} } = options;
      const instance = options.create({
        extensions: [
          ComarkKit.configure({
            componentView: components === false ? undefined : options.view(components),
            ...options.kit,
            starterKit: pageStarterKit(page, options.kit?.starterKit),
          }),
          MarkdownPaste.configure({
            ...page,
            storeFrontmatter: true,
          }),
          ...(options.extensions ?? []),
        ],
        content: { ...read.doc, attrs: { frontmatter } },
        editable: check.editable,
        onUpdate: () => {
          if (loading) return;
          const fields = instance.state.doc.attrs.frontmatter;
          if (fields && fields !== frontmatter) {
            frontmatter = fields;
            options.change();
          }
          save(instance);
        },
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
      if (!destroyed && !echoes.seen(markdown)) void load(markdown);
    },
    destroy() {
      destroyed = true;
      queued = undefined;
      editor?.destroy();
    },
  };
}
