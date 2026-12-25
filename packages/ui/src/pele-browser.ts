// `comark-ui/pele` for the `browser` condition: Pele's drawing helpers arrive with `load()`, when a document has a
// diagram, and `helpers` holds them from then on. Until then a diagram is its source.
import type * as Render from "comark-pele/render";

export { default } from "comark-pele";
export let helpers: typeof Render | undefined;

let loading: Promise<typeof Render> | undefined;
// A failed load is forgotten, so the next diagram to mount asks again.
export const load = () =>
  (loading ??= import("comark-pele/render").then(
    (module) => (helpers = module),
    (error: unknown) => {
      loading = undefined;
      throw error;
    },
  ));
