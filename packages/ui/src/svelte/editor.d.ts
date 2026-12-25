import type { AnyExtension, Editor, NodeViewRenderer } from "@tiptap/core";
import type { Component } from "svelte";
import type { ComarkPlugin } from "comark";
import type { PropertiesOptions } from "comark-properties";
import type {
  ComarkKitOptions,
  ComponentField,
  ComponentInfo as CoreInfo,
  ComponentProp,
  PageParser,
} from "comark-ui/editor";

export { componentViewCss } from "comark-ui/editor";
export type { ComponentField, ComponentProp };

/** What the editor shows for one component name, with a Svelte component as an `icon` if it needs one. */
export type ComponentInfo = CoreInfo<Component<{ class?: string; "aria-hidden"?: string }>>;

/** A Svelte component that draws a typed prop's field, such as a media picker. It gets the `field`. */
export type FieldComponent = Component<{ field: ComponentField }>;

export interface ComponentViewOptions {
  /** What to show for each component name. A component that isn't listed shows its name and edits props as text. */
  components?: Record<string, ComponentInfo>;
  /** The component that draws a typed field. Return `undefined` for the panel's own field. */
  field?: (field: ComponentField) => FieldComponent | undefined;
}

/** The node view `ComarkKit`'s `componentView` option takes. */
export function componentView(options?: ComponentViewOptions): NodeViewRenderer;

export interface CreateComarkEditorOptions
  extends PageParser, Omit<ComponentViewOptions, "components"> {
  /** Added after ComarkKit, such as a placeholder. */
  extensions?: AnyExtension[];
  kit?: ComarkKitOptions;
  /** What the component view shows for each component name, or `false` to draw components as bare elements. */
  components?: Record<string, ComponentInfo> | false;
  /** Gets the Markdown after each edit. */
  onChange?: (markdown: string) => void;
}

export interface ComarkEditorState {
  readonly editor: Editor | undefined;
  /** False for a document the editor can't save unchanged, which opens read-only. */
  readonly editable: boolean;
  /** The document's frontmatter, which the editor keeps beside the text and writes back on each save. */
  readonly frontmatter: Record<string, unknown>;
}

/** A Tiptap editor bound to the Markdown `markdown()` returns. Call it while a component initializes. */
export function createComarkEditor(
  markdown: () => string,
  options?: CreateComarkEditorOptions,
): ComarkEditorState;

/** Shows an editor in the element: `<div use:editorContent={editor}></div>`. */
export function editorContent(
  element: HTMLElement,
  editor: Editor | undefined,
): { update(editor: Editor | undefined): void };

/** `<ComarkEditor bind:value />`: `createComarkEditor` as a component, with the frontmatter rows above the text. */
export const ComarkEditor: Component<
  {
    value: string;
    /** The frontmatter keys that comark-properties shows on the page show above the text. Pass its options, or `false`. */
    properties?: PropertiesOptions | boolean;
    extensions?: AnyExtension[];
    kit?: ComarkKitOptions;
    plugins?: ComarkPlugin<any, any>[];
    registerDefaultPlugins?: boolean;
    components?: Record<string, ComponentInfo> | false;
    field?: (field: ComponentField) => FieldComponent | undefined;
  } & Record<string, unknown>,
  {},
  "value"
>;
