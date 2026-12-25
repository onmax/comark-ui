import type { Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { startUploads, uploadPlugin } from "../../src/editor.ts";

/** What each framework's fixture gives the shared suite: a parent that holds the Markdown and an editor under it. */
export interface Handle {
  /** The editor, once it is made. */
  editor(): Editor | undefined;
  /** The Markdown the parent holds: the last edit's, or what `set` gave. */
  markdown(): string;
  /** The parent changes the Markdown from outside. */
  set(markdown: string): void;
  /** How many times the editor called `onChange`. */
  changes(): number;
  unmount(): void;
}

export interface MountOptions {
  markdown: string;
  /** React's StrictMode, which mounts everything twice in development. The other frameworks ignore it. */
  strict?: boolean;
  /** How long the parent takes to hand an edit back as the new value, in milliseconds. Each edit waits the same, so they return in order. */
  delay?: number;
}

export interface Fixture {
  mount(host: HTMLElement, options: MountOptions): Handle;
  /** Sends a file through the upload plugin as a drop would. */
  upload: typeof upload;
  /** Puts a class on the first card with a node decoration, or takes it off. */
  decorate: typeof decorate;
}

/** The info every fixture gives the editor, with a host field for `image`. */
export const components = {
  card: {
    label: "Card",
    props: {
      title: { label: "Title" },
      image: { type: "image", label: "Image" },
      cover: { type: "image", label: "Cover" },
      open: { type: "boolean", label: "Open" },
    },
  },
  badge: { label: "Badge", props: { color: { options: ["info", "success"], label: "Color" } } },
};

/** Sends one file through the upload plugin as a drop would, without a file dialog, and waits for its Markdown. */
export async function upload(editor: Editor, file: File, url: string) {
  const options = { accept: () => true, upload: async () => url };
  editor.registerPlugin(uploadPlugin(options));
  const [done] = startUploads(editor.view, [file], 1, options);
  await done;
}

/** The editor a `.ProseMirror` element belongs to, which Tiptap sets on it. */
export const editorIn = (host: HTMLElement): Editor | undefined =>
  (host.querySelector(".ProseMirror") as (HTMLElement & { editor?: Editor }) | null)?.editor;

const flagged = new PluginKey<boolean>("flagged");

/** Sets or removes the class `flagged` on every card, as a decoration, which ProseMirror puts on the node view's element. */
export function decorate(editor: Editor, on: boolean) {
  if (flagged.getState(editor.state) === undefined)
    editor.registerPlugin(
      new Plugin({
        key: flagged,
        state: { init: () => false, apply: (tr, value) => tr.getMeta(flagged) ?? value },
        props: {
          decorations(state) {
            if (!flagged.getState(state)) return null;
            const found: Decoration[] = [];
            state.doc.descendants((node, pos) => {
              if (node.attrs.name === "card")
                found.push(Decoration.node(pos, pos + node.nodeSize, { class: "flagged" }));
            });
            return DecorationSet.create(state.doc, found);
          },
        },
      }),
    );
  editor.view.dispatch(editor.state.tr.setMeta(flagged, on));
}
