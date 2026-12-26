import { defineComponent, h, onMounted, onBeforeUnmount, ref } from "vue";
import { typesetCss } from "./typeset-css.ts";
import { shareTypeset } from "./typeset-sheet.ts";

// Rendered with the document rather than added on mount, so `@scope` styles its root and server renders arrive styled.
// Once mounted, the styles move to the one sheet the page shares.
export const typeset = defineComponent({
  name: "ComarkTypeset",
  setup() {
    const style = ref<HTMLStyleElement>();
    let release = () => {};
    onMounted(() => (release = shareTypeset(style.value!)));
    onBeforeUnmount(() => release());
    return () => h("style", { ref: style, "data-comark-typeset": "", innerHTML: typesetCss });
  },
});

export const components = { "typeset-styles": typeset };
