import { MarkdownDocument } from "@comark/vue";
import { parseMarkdown } from "comark";
import { createApp, h, shallowRef, Suspense } from "vue";
import { typeset } from "../../src/typeset.ts";
import { components } from "../../src/vue-typeset.ts";
import type { Fixture } from "./types.ts";

export const fixture: Fixture = {
  async mount(host, sources) {
    const values = shallowRef(
      await Promise.all(
        sources.map((source) =>
          parseMarkdown(source.markdown, { plugins: source.typeset ? [typeset()] : [] }),
        ),
      ),
    );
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
      drop(index) {
        dropped.add(index);
        values.value = [...values.value];
      },
    };
  },
};
