import { mount, unmount } from "svelte";
import Host from "./Host.svelte";
// @ts-expect-error The store is a Svelte module with runes.
import { store } from "./store.svelte.js";
import { components, editorIn, type Fixture, upload } from "./types.ts";

export const fixture: Fixture = {
  upload,
  mount(host, { markdown }) {
    const state = store(markdown) as { value: string };
    let changes = 0;
    const app = mount(Host, {
      target: host,
      props: {
        components,
        get value() {
          return state.value;
        },
        set value(next: string) {
          changes++;
          state.value = next;
        },
      },
    });
    return {
      editor: () => editorIn(host),
      markdown: () => state.value,
      set: (next) => (state.value = next),
      changes: () => changes,
      unmount: () => void unmount(app),
    };
  },
};
