import { defineAsyncComponent, defineComponent, h, onBeforeUnmount, onMounted, ref } from "vue";
import type { MountOptions } from "comark-pele/render";
import { mermaidBar, mermaidOptions, startMermaid } from "./client.ts";

// Pele is about 270 kB gzipped, so it loads only when a document has a diagram. Vue's server renderer waits for it, so a
// server render still arrives drawn.
const Pele = defineAsyncComponent(() => import("comark-pele/vue").then((module) => module.Pele));

// Pele's card in `.cmm` with the bar of buttons, as `comark-ui/html` draws it. In the browser Pele's own `mount()` zooms
// the diagram in place, so it doesn't zoom with comark-zoom.
export const Mermaid = defineComponent({
  name: "ComarkMermaid",
  inheritAttrs: false,
  props: { content: { type: String, default: "" } },
  setup(props, { attrs }) {
    const block = ref<HTMLElement>();
    // Pele draws again when its options change identity.
    let given: MountOptions | undefined;
    let options = mermaidOptions(undefined, () => block.value);
    const optionsFor = (next: MountOptions | undefined) => {
      if (next !== given) options = mermaidOptions((given = next), () => block.value);
      return options;
    };
    let stop = () => {};
    onMounted(() => (stop = startMermaid(block.value)));
    onBeforeUnmount(() => stop());
    return () =>
      h(
        "div",
        { ref: block, class: "cmm", "data-comark-frame": "", "data-source": props.content },
        [
          // SAFETY: Comark passes the node's attributes, whose `class` is a string, as Pele's prop takes it, and a host
          // that renders the component itself passes Pele's own options.
          h(Pele, {
            ...(attrs as { class?: string }),
            content: props.content,
            options: optionsFor(attrs.options as MountOptions | undefined),
          }),
          h("div", { class: "cmm-bar", innerHTML: mermaidBar() }),
        ],
      );
  },
});

export const components = { pele: Mermaid };
