import { MarkdownDocument } from "@comark/vue";
import { parseMarkdown } from "comark";
import { createApp, h, shallowRef, Suspense } from "vue";
import { typeset } from "../../src/typeset.ts";
import { components } from "../../src/vue-typeset.ts";
import type { Fixture, Source } from "./types.ts";

export const fixture: Fixture = {
  async mount(host, sources) {
    const parse = (source: Source) =>
      parseMarkdown(source.markdown, { plugins: source.typeset ? [typeset()] : [] });
    const values = shallowRef(await Promise.all(sources.map(parse)));
    const dropped = new Set<number>();
    createApp({
      render: () =>
        values.value.map((value, index) =>
          dropped.has(index)
            ? null
            : h(Suspense, { key: index }, () =>
                h("section", h(MarkdownDocument, { value, components })),
              ),
        ),
    }).mount(host);
    return {
      async update(index, markdown) {
        const next = await parse({ ...sources[index], markdown });
        values.value = values.value.map((value, at) => (at === index ? next : value));
      },
      drop(index) {
        dropped.add(index);
        values.value = [...values.value];
      },
    };
  },
};
