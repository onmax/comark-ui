import { MarkdownDocument } from "@comark/vue";
import { parseMarkdown } from "comark";
import { createSSRApp, h, Suspense } from "vue";
import { renderToString } from "vue/server-renderer";
import { typeset } from "../../../src/typeset.ts";
import { components } from "../../../src/vue-typeset.ts";
const make = async () => {
  const values = await Promise.all(
    [0, 1, 2].map((i) => parseMarkdown(`# T${i}\n\nbody`, { plugins: [typeset()] })),
  );
  return () =>
    createSSRApp({
      render: () =>
        values.map((value, i) =>
          h(Suspense, { key: i }, () => h("section", h(MarkdownDocument, { value, components }))),
        ),
    });
};
export const render = async () => renderToString((await make())());
export const hydrate = async (host: HTMLElement) => {
  (await make())().mount(host);
};
