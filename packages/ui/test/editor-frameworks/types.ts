import type { Editor } from "@tiptap/core";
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
}

export interface Fixture {
  mount(host: HTMLElement, options: MountOptions): Handle;
  /** Sends a file through the upload plugin as a drop would. */
  upload: typeof upload;
}

/** The info every fixture gives the editor, with a host field for `image`. */
export const components = {
  card: {
    label: "Card",
    props: {
      title: { label: "Title" },
      image: { type: "image", label: "Image" },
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
