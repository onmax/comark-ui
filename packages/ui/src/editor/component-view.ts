import type { NodeViewRenderer } from "@tiptap/core";
import { nodeViewProps, VueNodeViewRenderer } from "@tiptap/vue-3";
import {
  type Component,
  defineComponent,
  h,
  inject,
  onBeforeUnmount,
  onMounted,
  type PropType,
  type Ref,
  ref,
  type VNode,
  type VNodeChild,
} from "vue";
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
  PropsPanel,
  stopEvent,
} from "./component-model.ts";

/** What the editor shows for one component name, with a Vue component as an `icon` if it needs one. */
export type ComponentInfo = CoreInfo<Component>;
export type ComponentViewOptions = CoreOptions<Component, VNodeChild>;
export type { ComponentField, ComponentProp };

function icon(info: ComponentInfo | undefined): VNode | null {
  if (!info?.icon) return null;
  return isString(info.icon)
    ? h("span", { class: ["cev-icon", info.icon], "aria-hidden": "true" })
    : h(info.icon, { class: "cev-icon", "aria-hidden": "true" });
}

const as = { as: { type: String, default: "div" } };

/*
 * Tiptap's `NodeViewContent` and `NodeViewWrapper`, which read what the node view provides through the `inject` and
 * `mounted` options. An app built without Vue's options API, as Nuxt 5 builds one, drops those, and the content was
 * drawn into an element that is never on the page.
 */
const NodeViewContent = defineComponent({
  props: as,
  setup(props) {
    const place = inject<(element: HTMLElement | null) => void>("nodeViewContentRef")!;
    const element = ref<HTMLElement | null>(null);
    onMounted(() => place(element.value));
    onBeforeUnmount(() => place(null));
    return () =>
      h(props.as, {
        ref: element,
        style: { whiteSpace: "pre-wrap" },
        "data-node-view-content": "",
      });
  },
});

const NodeViewWrapper = defineComponent({
  props: as,
  setup(props, { slots }) {
    const onDragstart = inject<(event: DragEvent) => void>("onDragStart");
    const decorationClasses = inject<Ref<string>>("decorationClasses")!;
    return () =>
      h(
        props.as,
        {
          class: decorationClasses.value,
          style: { whiteSpace: "normal" },
          "data-node-view-wrapper": "",
          onDragstart,
        },
        slots.default?.(),
      );
  },
});

const ComponentView = defineComponent({
  name: "ComarkComponentView",
  props: {
    ...nodeViewProps,
    // SAFETY: Vue's runtime constructor cannot express the options object's type.
    options: { type: Object as PropType<ComponentViewOptions>, required: true },
  },
  setup(props) {
    const drawn = ref(0);
    const panel = new PropsPanel<Component, VNodeChild>({
      editor: props.editor,
      options: props.options,
      live: () => nodeAt(props.editor, props.getPos, props.node),
      update: (next) => props.updateAttributes({ props: next }),
      redraw: () => drawn.value++,
    });
    let unmount: (() => void) | undefined;
    onMounted(() => (unmount = panel.mount()));
    onBeforeUnmount(() => unmount?.());

    function typedField(field: FieldModel<VNodeChild>) {
      const { id, control, disabled, placeholder } = field;
      let content: VNodeChild;
      if (control === "custom") content = field.custom;
      else if (control === "checkbox")
        content = h("input", {
          id,
          type: "checkbox",
          checked: field.checked,
          disabled,
          onChange: field.change,
        });
      else if (control === "select")
        content = h("select", { id, value: field.text, disabled, onChange: field.change }, [
          h("option", { value: "" }, field.emptyLabel),
          ...(field.options ?? []).map((option) => h("option", { value: option }, option)),
        ]);
      else if (control === "json")
        content = h("textarea", {
          id,
          class: "cev-code",
          rows: 3,
          value: field.text,
          placeholder,
          disabled,
          spellcheck: false,
          onInput: field.input,
          onChange: field.change,
        });
      else
        content = h("input", {
          id,
          type: control === "number" ? "number" : "text",
          value: field.text,
          placeholder,
          disabled,
          onInput: field.input,
          onBlur: field.blur,
        });
      const label = h("label", { for: id }, field.label);
      const check = control === "checkbox";
      return h("div", { class: check ? "cev-field cev-check" : "cev-field" }, [
        check ? content : label,
        check ? label : content,
        field.description ? h("small", field.description) : null,
      ]);
    }

    return () => {
      void drawn.value;
      const view = panel.model(props.node);
      const { info, tag, title, id } = view;
      const content = h(
        "div",
        {
          ref: elementRef((element) => (panel.panel = element)),
          id,
          class: "cev-panel",
          style: `position-anchor:--${id}`,
          popover: "auto",
          [CHROME]: "",
          contenteditable: "false",
        },
        view.opened
          ? [
              h("p", { class: "cev-panel-title" }, [
                title,
                info?.label ? h("span", { class: "cev-code" }, tag) : null,
              ]),
              ...view.fields.map(typedField),
              ...view.raw.map((raw) =>
                h("div", { class: "cev-field cev-raw" }, [
                  h("label", { for: raw.id, class: "cev-code" }, raw.key),
                  h("input", {
                    id: raw.id,
                    value: raw.text,
                    disabled: raw.disabled,
                    onInput: raw.input,
                  }),
                  raw.remove
                    ? h(
                        "button",
                        {
                          type: "button",
                          class: "cev-remove",
                          "aria-label": `Remove ${raw.key}`,
                          onClick: raw.remove,
                        },
                        "×",
                      )
                    : null,
                ]),
              ),
              view.empty ? h("p", { class: "cev-empty" }, "No props.") : null,
              view.add
                ? h("form", { class: "cev-add", onSubmit: view.add.submit }, [
                    h("input", {
                      class: "cev-code",
                      placeholder: "prop",
                      "aria-label": "New prop's name",
                      value: view.add.key,
                      onInput: view.add.setKey,
                    }),
                    h("input", {
                      placeholder: "value",
                      "aria-label": "New prop's value",
                      value: view.add.value,
                      onInput: view.add.setValue,
                    }),
                    h("button", { type: "submit" }, "Add"),
                  ])
                : null,
            ]
          : undefined,
      );
      const button = (attrs: Record<string, unknown>, children: VNodeChild[]) =>
        h(
          "button",
          {
            ref: elementRef((element) => (panel.button = element)),
            type: "button",
            style: `anchor-name:--${id}`,
            popovertarget: id,
            ...attrs,
          },
          children,
        );

      if (view.inline)
        return h(
          NodeViewWrapper,
          { as: "span", class: "cev-inline", "data-comark-inline": view.name },
          () => [
            h(NodeViewContent, { as: "span", class: "cev-text" }),
            button(
              {
                class: "cev-tag",
                title: view.summary || undefined,
                contenteditable: "false",
                [CHROME]: "",
              },
              [icon(info), h("span", { class: "cev-visually-hidden" }, "Props of "), tag],
            ),
            content,
          ],
        );

      return h(
        NodeViewWrapper,
        { as: "div", class: "cev-block", "data-comark-block": view.name },
        () => [
          h("div", { class: "cev-bar", contenteditable: "false", [CHROME]: "" }, [
            icon(info),
            h("span", { class: "cev-name" }, title),
            info?.label ? h("span", { class: "cev-code cev-tag-name" }, tag) : null,
            view.html
              ? null
              : button({ class: "cev-props" }, [
                  h("span", { class: "cev-visually-hidden" }, `Props of ${title}: `),
                  view.summary || (view.can ? "Add props" : "No props"),
                ]),
            view.html ? null : content,
          ]),
          h(NodeViewContent, { as: "div", class: "cev-body" }),
        ],
      );
    };
  },
});

// SAFETY: a template ref on a plain element gets that element, or null when it unmounts.
const elementRef = (set: (element: HTMLElement | undefined) => void) => (element: unknown) =>
  set(element as HTMLElement | undefined);

/**
 * The node view `ComarkKit`'s `componentView` option takes: a block component shows its name and props above its
 * editable content and slots, and an inline one a tag after its text. Each opens a panel that edits the props through
 * a transaction on the node's `props` attribute, so the schema and the Markdown the codec writes stay as they are.
 */
export function componentView(options: ComponentViewOptions = {}): NodeViewRenderer {
  const component = defineComponent({
    props: nodeViewProps,
    setup: (props) => () => h(ComponentView, { ...props, options }),
  });
  return VueNodeViewRenderer(component, { stopEvent });
}

export { componentViewCss };
