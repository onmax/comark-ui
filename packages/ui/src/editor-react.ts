import { type AnyExtension, Editor } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import type { Node } from "comark";
import { rowsOf, type PropertiesOptions } from "comark-properties";
import { Properties } from "comark-properties/react";
import {
  type ComponentProps,
  createElement,
  Fragment,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { childrenOf, isElement } from "../../../shared/nodes.ts";
import {
  type ComponentField,
  type ComponentIcon,
  type ComponentInfo,
  componentView,
} from "./editor/component-view-react.ts";
import {
  bindEditor,
  type ComarkKitOptions,
  type EditorBinding,
  type PageParser,
} from "./editor.ts";

/**
 * Pass how the page parses Markdown, `plugins` and `registerDefaultPlugins` as given to Comark's parser, so the editor
 * reads a document as readers see it, and opens read-only one a save would change for them. The editor is made once,
 * when the component mounts, from the first render's `plugins`, `registerDefaultPlugins`, `extensions`, `kit` and
 * `components`. `field` and `onChange` are read at each use.
 */
export interface UseComarkEditorOptions extends PageParser {
  /** Added after ComarkKit, such as a placeholder. */
  extensions?: AnyExtension[];
  kit?: ComarkKitOptions;
  /**
   * What the component view shows for each component name, with the props it edits as typed fields, or `false` to
   * draw components as bare elements. A `componentView` in `kit` replaces the view.
   */
  components?: Record<string, ComponentInfo> | false;
  /** Draws a typed prop's field, such as a media picker. Return `undefined` for the view's own field. */
  field?: (field: ComponentField) => ReactNode | undefined;
  /** Gets the Markdown after each edit. Pass it back as `markdown` to keep the editor in step. */
  onChange?: (markdown: string) => void;
}

interface State {
  editor: Editor | undefined;
  editable: boolean;
  frontmatter: Record<string, unknown>;
}

const empty: State = { editor: undefined, editable: false, frontmatter: {} };

/**
 * A Tiptap editor bound to a Markdown string: an edit calls `onChange` with the Markdown, and a `markdown` that isn't
 * what the last edit wrote reloads the editor. A document the editor can't save unchanged (see `checkMarkdown`) opens
 * read-only, with `editable` false. The editor appears after the first render, since reading Markdown is async, and
 * never on the server.
 */
export function useComarkEditor(markdown: string, options: UseComarkEditorOptions = {}): State {
  const [state, setState] = useState(empty);
  const latest = useRef(options);
  latest.current = options;
  const binding = useRef<EditorBinding<Editor>>(undefined);

  useEffect(() => {
    const first = latest.current;
    const next = bindEditor<ComponentIcon, Editor>({
      ...first,
      view: (components) =>
        componentView({ components, field: (field) => latest.current.field?.(field) }),
      create: (config) => new Editor(config),
      write: (value) => latest.current.onChange?.(value),
      change: () =>
        setState({ editor: next.editor, editable: next.editable, frontmatter: next.frontmatter }),
    });
    binding.current = next;
    return () => {
      binding.current = undefined;
      next.destroy();
      setState(empty);
    };
  }, []);
  useEffect(() => binding.current?.sync(markdown), [markdown]);

  return state;
}

/** A comark node as a React node, for the few elements the properties rows hold. */
function reactNode(node: Node, key: number): ReactNode {
  if (!isElement(node)) return Array.isArray(node) ? null : node;
  return createElement(node[0], { ...node[1], key }, ...childrenOf(node).map(reactNode));
}

export interface ComarkEditorProps
  extends UseComarkEditorOptions, Omit<ComponentProps<"div">, "onChange"> {
  /** The Markdown the editor shows. */
  markdown: string;
  /** The frontmatter keys that comark-properties shows on the page show above the text. Pass its options, or `false`. */
  properties?: PropertiesOptions | boolean;
}

/**
 * `useComarkEditor` as a component: `<ComarkEditor markdown={text} onChange={setText} />`. The frontmatter keys that
 * comark-properties shows on the page show above the text the same way, read-only. Other props go to the element that
 * holds the text.
 */
export function ComarkEditor({
  markdown,
  onChange,
  properties = true,
  extensions,
  kit,
  plugins,
  registerDefaultPlugins,
  components,
  field,
  ...rest
}: ComarkEditorProps) {
  const { editor, frontmatter } = useComarkEditor(markdown, {
    onChange,
    extensions,
    kit,
    plugins,
    registerDefaultPlugins,
    components,
    field,
  });
  if (!editor) return null;
  const content = createElement(EditorContent, { ...rest, editor });
  if (properties === false) return content;
  const { rows } = rowsOf(frontmatter, properties === true ? {} : properties);
  return rows.length
    ? createElement(
        Fragment,
        null,
        createElement(Properties, null, ...rows.map(reactNode)),
        content,
      )
    : content;
}

export {
  componentView,
  componentViewCss,
  type ComponentField,
  type ComponentInfo,
  type ComponentProp,
  type ComponentViewOptions,
} from "./editor/component-view-react.ts";
