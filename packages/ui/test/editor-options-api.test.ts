// @vitest-environment happy-dom
import { EditorContent } from "@tiptap/vue-3";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { createApp, defineComponent, h, ref } from "vue";
import { useComarkEditor } from "../src/editor-vue.ts";

// The root config runs this file as Nuxt 5 builds an app: `__VUE_OPTIONS_API__` false, on Vue's bundler build.
const source = `::trail-card{variant="outline" href="/hike"}
## A heading

- a list
::

A :badge[New]{color="success"} word.
`;

let unmount = () => {};
afterEach(() => unmount());

it("runs without the options API", () => {
  const mounted = vi.fn();
  const app = createApp({ mounted, render: () => h("div") });
  app.mount(document.createElement("div"));
  app.unmount();
  expect(mounted).not.toHaveBeenCalled();
});

it("draws a component's content when the app is built without the options API", async () => {
  const markdown = ref(source);
  const host = document.createElement("div");
  document.body.append(host);
  const app = createApp(
    defineComponent(() => {
      const { editor } = useComarkEditor(markdown);
      return () => (editor.value ? h(EditorContent, { editor: editor.value }) : null);
    }),
  );
  app.mount(host);
  unmount = () => {
    app.unmount();
    host.remove();
  };
  await vi.waitFor(() => expect(host.querySelector(".cev-inline")).not.toBeNull());

  const body = host.querySelector(".cev-block[data-comark-block='trail-card'] > .cev-body");
  expect(body?.querySelector("h2")?.textContent).toBe("A heading");
  expect(body?.querySelector("li")?.textContent).toBe("a list");
  expect(host.querySelector(".cev-inline > .cev-text")?.textContent).toBe("New");
});
