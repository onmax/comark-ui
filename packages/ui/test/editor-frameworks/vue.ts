import { createApp, defineComponent, h, ref } from "vue";
import { ComarkEditor } from "../../src/editor-vue.ts";
import { components, editorIn, type Fixture, upload } from "./types.ts";

export const fixture: Fixture = {
  upload,
  mount(host, { markdown }) {
    const value = ref(markdown);
    let changes = 0;
    const app = createApp(
      defineComponent(
        () => () =>
          h(
            ComarkEditor,
            {
              modelValue: value.value,
              components,
              "onUpdate:modelValue": (next: string) => {
                changes++;
                value.value = next;
              },
            },
            {
              field: ({
                prop,
                update,
              }: {
                prop: { type?: string };
                update: (v: unknown) => void;
              }) =>
                prop.type === "image"
                  ? h(
                      "button",
                      { class: "pick", type: "button", onClick: () => update("picked.png") },
                      "Pick",
                    )
                  : undefined,
            },
          ),
      ),
    );
    app.mount(host);
    return {
      editor: () => editorIn(host),
      markdown: () => value.value,
      set: (next) => (value.value = next),
      changes: () => changes,
      unmount: () => app.unmount(),
    };
  },
};
