import type { NodeViewRenderer } from "@tiptap/core";
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type ReactNodeViewProps,
} from "@tiptap/react";
import {
  type ChangeEvent,
  type ComponentProps,
  type ComponentType,
  createElement as h,
  type ReactNode,
  useEffect,
  useReducer,
  useState,
} from "react";
import { isString } from "../../../../shared/text.ts";
import {
  CHROME,
  type ComponentField,
  type ComponentInfo as CoreInfo,
  type ComponentProp,
  type ComponentViewOptions as CoreOptions,
  componentViewCss,
  type FieldModel,
  nodeAt,
  type PanelModel,
  PropsPanel,
  stopEvent,
} from "./component-model.ts";

/** A React component an `icon` can be. */
export type ComponentIcon = ComponentType<{ className?: string; "aria-hidden"?: string }>;

/** What the editor shows for one component name, with a React component as an `icon` if it needs one. */
export type ComponentInfo = CoreInfo<ComponentIcon>;
export type ComponentViewOptions = CoreOptions<ComponentIcon, ReactNode>;
export type { ComponentField, ComponentProp };

function icon(info: ComponentInfo | undefined): ReactNode {
  if (!info?.icon) return null;
  return isString(info.icon)
    ? h("span", { className: `cev-icon ${info.icon}`, "aria-hidden": "true" })
    : h(info.icon, { className: "cev-icon", "aria-hidden": "true" });
}

// The panel's handlers read the event's target, which the native event shares with React's synthetic one.
const native =
  (handler: (event: Event) => void) =>
  ({ nativeEvent }: { nativeEvent: Event }) =>
    handler(nativeEvent);

/**
 * An input for a prop's text. A node's props reach React in a later render than the keystroke, so a controlled input
 * that waits for them puts the old text back and then the new, with the caret at the end. This one keeps what is typed
 * until the document gives a different text.
 */
function PropInput({
  value,
  onChange,
  ...rest
}: { value: string } & Omit<ComponentProps<"input">, "value">) {
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setDraft(value);
  }
  return h("input", {
    ...rest,
    value: draft,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      setDraft(event.currentTarget.value);
      onChange?.(event);
    },
  });
}

function typedField(field: FieldModel<ReactNode>) {
  const { id, control, disabled, placeholder } = field;
  let content: ReactNode;
  if (control === "custom") content = field.custom;
  else if (control === "checkbox")
    content = h("input", {
      id,
      type: "checkbox",
      checked: field.checked,
      disabled,
      onChange: native(field.change),
    });
  else if (control === "select")
    content = h(
      "select",
      { id, value: field.text, disabled, onChange: native(field.change) },
      h("option", { value: "" }, field.emptyLabel),
      ...(field.options ?? []).map((option) => h("option", { key: option, value: option }, option)),
    );
  else if (control === "json")
    // A native `change` on a textarea is its blur; React's `onChange` is every input.
    content = h("textarea", {
      id,
      className: "cev-code",
      rows: 3,
      value: field.text,
      placeholder,
      disabled,
      spellCheck: false,
      onChange: native(field.input),
      onBlur: native(field.change),
    });
  else
    content = h(PropInput, {
      id,
      type: control === "number" ? "number" : "text",
      value: field.text,
      placeholder,
      disabled,
      onChange: native(field.input),
      onBlur: field.blur,
    });
  const label = h("label", { htmlFor: id }, field.label);
  const check = control === "checkbox";
  return h(
    "div",
    { key: field.prop, className: check ? "cev-field cev-check" : "cev-field" },
    check ? content : label,
    check ? label : content,
    field.description ? h("small", null, field.description) : null,
  );
}

/** What the panel holds once it has opened. */
const form = ({ info, tag, title, ...view }: PanelModel<ComponentIcon, ReactNode>) => [
  h(
    "p",
    { className: "cev-panel-title" },
    title,
    info?.label ? h("span", { className: "cev-code" }, tag) : null,
  ),
  ...view.fields.map(typedField),
  ...view.raw.map((raw) =>
    h(
      "div",
      { key: raw.key, className: "cev-field cev-raw" },
      h("label", { htmlFor: raw.id, className: "cev-code" }, raw.key),
      h(PropInput, {
        id: raw.id,
        value: raw.text,
        disabled: raw.disabled,
        onChange: native(raw.input),
      }),
      raw.remove
        ? h(
            "button",
            {
              type: "button",
              className: "cev-remove",
              "aria-label": `Remove ${raw.key}`,
              onClick: raw.remove,
            },
            "×",
          )
        : null,
    ),
  ),
  view.empty ? h("p", { className: "cev-empty" }, "No props.") : null,
  view.add
    ? h(
        "form",
        { className: "cev-add", onSubmit: native(view.add.submit) },
        h("input", {
          className: "cev-code",
          placeholder: "prop",
          "aria-label": "New prop's name",
          value: view.add.key,
          onChange: native(view.add.setKey),
        }),
        h("input", {
          placeholder: "value",
          "aria-label": "New prop's value",
          value: view.add.value,
          onChange: native(view.add.setValue),
        }),
        h("button", { type: "submit" }, "Add"),
      )
    : null,
];

const chrome = { contentEditable: false, suppressContentEditableWarning: true, [CHROME]: "" };

function ComponentView(props: ReactNodeViewProps & { options: ComponentViewOptions }) {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const [panel] = useState(
    () =>
      new PropsPanel<ComponentIcon, ReactNode>({
        editor: props.editor,
        options: props.options,
        live: () => nodeAt(props.editor, props.getPos, props.node),
        update: (next) => props.updateAttributes({ props: next }),
        redraw,
      }),
  );
  useEffect(() => panel.mount(), [panel]);
  const view = panel.model(props.node);
  const { info, tag, title, id } = view;
  const content = h(
    "div",
    {
      ref: (element: HTMLDivElement | null) => {
        panel.panel = element ?? undefined;
      },
      id,
      className: "cev-panel",
      style: { positionAnchor: `--${id}` },
      popover: "auto",
      ...chrome,
    },
    ...(view.opened ? form(view) : []),
  );
  const button = (attrs: Record<string, unknown>, ...children: ReactNode[]) =>
    h(
      "button",
      {
        ref: (element: HTMLButtonElement | null) => {
          panel.button = element ?? undefined;
        },
        type: "button",
        style: { anchorName: `--${id}` },
        popoverTarget: id,
        ...attrs,
      },
      ...children,
    );

  if (view.inline)
    return h(
      NodeViewWrapper,
      { as: "span", className: "cev-inline", "data-comark-inline": view.name },
      h(NodeViewContent, { as: "span", className: "cev-text" }),
      button(
        { className: "cev-tag", title: view.summary || undefined, ...chrome },
        icon(info),
        h("span", { className: "cev-visually-hidden" }, "Props of "),
        tag,
      ),
      content,
    );

  return h(
    NodeViewWrapper,
    { as: "div", className: "cev-block", "data-comark-block": view.name },
    h(
      "div",
      { className: "cev-bar", ...chrome },
      icon(info),
      h("span", { className: "cev-name" }, title),
      info?.label ? h("span", { className: "cev-code cev-tag-name" }, tag) : null,
      view.html
        ? null
        : button(
            { className: "cev-props" },
            h("span", { className: "cev-visually-hidden" }, `Props of ${title}: `),
            view.summary || (view.can ? "Add props" : "No props"),
          ),
      view.html ? null : content,
    ),
    h(NodeViewContent, { as: "div", className: "cev-body" }),
  );
}

/**
 * The node view `ComarkKit`'s `componentView` option takes: a block component shows its name and props above its
 * editable content and slots, and an inline one a tag after its text. Each opens a panel that edits the props through
 * a transaction on the node's `props` attribute, so the schema and the Markdown the codec writes stay as they are.
 */
export function componentView(options: ComponentViewOptions = {}): NodeViewRenderer {
  const component = (props: ReactNodeViewProps) => h(ComponentView, { ...props, options });
  return ReactNodeViewRenderer(component, { stopEvent });
}

export { componentViewCss };
