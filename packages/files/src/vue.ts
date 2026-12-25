import { defineComponent, h, onBeforeUnmount, onMounted } from "vue";
import { Icon } from "comark-icon/vue/renderers";
import { css, start } from "./client.ts";

export { default } from "./index.ts";

/** `::files` for `@comark/vue`. */
export const Files = /* @__PURE__ */ defineComponent({
  name: "Files",
  // The other renderers drop `{#id .class}`, so Vue drops it too instead of falling it through to the root.
  inheritAttrs: false,
  props: { uid: String, count: [String, Number], title: String },
  setup(props, { slots }) {
    let stop = () => {};
    onMounted(() => (stop = start(css)));
    onBeforeUnmount(() => stop());
    return () =>
      h(
        "div",
        {
          class: "cfs",
          id: props.uid,
          "data-comark-mounts": "",
          "data-comark-frame": "",
          "data-wide": "",
        },
        [slots.default?.()],
      );
  },
});

/** A file or folder's icon in the tree, for `@comark/vue`. */
export const FilesIcon = /* @__PURE__ */ defineComponent({
  name: "FilesIcon",
  inheritAttrs: false,
  props: { image: String, ratio: [String, Number], mask: [String, Boolean] },
  setup: (props) => () => h(Icon, { image: props.image, ratio: props.ratio, mask: props.mask }),
});

/** Pass these as `components` to `@comark/vue`. */
export const components = { Files, FilesIcon };
