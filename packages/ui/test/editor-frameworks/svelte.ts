import { mount, unmount } from "svelte";
import Host from "./Host.svelte";
// @ts-expect-error The store is a Svelte module with runes.
import { store } from "./store.svelte.js";
import { components, decorate, editorIn, type Fixture, upload } from "./types.ts";

export const fixture: Fixture = {
  upload,
  decorate,
  mount(host, { markdown, delay = 0 }) {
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
          if (delay) setTimeout(() => (state.value = next), delay);
          else state.value = next;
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
