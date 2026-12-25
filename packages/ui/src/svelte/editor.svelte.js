// A Tiptap editor bound to a Markdown string, for Svelte 5. The state is `bindEditor`'s, the same one Vue and React use.
import { Editor } from "@tiptap/core";
import { bindEditor } from "comark-ui/editor";
import { untrack } from "svelte";
import { componentView } from "./component-view.svelte.js";

/**
 * A Tiptap editor bound to the Markdown `markdown()` returns: an edit calls `onChange` with the Markdown, and a
 * `markdown()` that isn't what the last edit wrote reloads the editor. A document the editor can't save unchanged opens
 * read-only, with `editable` false. Call it while a component initializes. The editor appears after the first render,
 * since reading Markdown is async, and never on the server.
 */
export function createComarkEditor(markdown, options = {}) {
  let state = $state.raw({ editor: undefined, editable: false, frontmatter: {} });
  const binding = bindEditor({
    ...options,
    view: (components) => componentView({ components, field: options.field }),
    create: (config) => new Editor(config),
    write: (value) => options.onChange?.(value),
    change: () => {
      state = {
        editor: binding.editor,
        editable: binding.editable,
        frontmatter: binding.frontmatter,
      };
    },
  });
  $effect(() => {
    const value = markdown();
    untrack(() => binding.sync(value));
  });
  $effect(() => () => binding.destroy());
  return {
    get editor() {
      return state.editor;
    },
    get editable() {
      return state.editable;
    },
    get frontmatter() {
      return state.frontmatter;
    },
  };
}

/** Shows an editor in the element: `<div use:editorContent={editor}></div>`. */
export function editorContent(element, editor) {
  const show = (current) => {
    if (!current || current.isDestroyed || current.options.element === element) return;
    element.append(...current.view.dom.parentNode.childNodes);
    current.view.updateRoot();
    current.setOptions({ element });
  };
  show(editor);
  return { update: show };
}
