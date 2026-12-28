import { defineComponent, getCurrentInstance, h, onMounted, onBeforeUnmount, ref } from "vue";
import { typesetCss } from "./typeset-css.ts";
import { hasSharedTypeset, shareTypeset } from "./typeset-sheet.ts";

// Rendered with the document rather than added on mount, so `@scope` styles its root and server renders arrive styled.
// Once mounted, the styles move to the one sheet the page shares, and later documents render without them.
export const typeset = defineComponent({
  name: "ComarkTypeset",
  setup() {
    const style = ref<HTMLStyleElement>();
    // Before a component mounts, its vnode has an element only when it hydrates one.
    const innerHTML = !getCurrentInstance()!.vnode.el && hasSharedTypeset() ? "" : typesetCss;
    let release = () => {};
    onMounted(() => (release = shareTypeset(style.value!)));
    onBeforeUnmount(() => release());
    return () => h("style", { ref: style, "data-comark-typeset": "", innerHTML });
  },
});

export const components = { "typeset-styles": typeset };
