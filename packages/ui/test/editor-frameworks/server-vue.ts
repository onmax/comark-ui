import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { ComarkEditor } from "../../src/editor-vue.ts";

export const render = (markdown: string) =>
  renderToString(createSSRApp({ render: () => h(ComarkEditor, { modelValue: markdown }) }));
