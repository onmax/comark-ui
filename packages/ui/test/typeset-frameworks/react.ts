import { MarkdownDocument } from "@comark/react";
import { parseMarkdown } from "comark";
import { createElement, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { typeset } from "../../src/typeset.ts";
import { components } from "../../src/react-typeset.ts";
import type { Fixture, Source } from "./types.ts";

export const fixture: Fixture = {
  async mount(host, sources) {
    const parse = (source: Source) =>
      parseMarkdown(source.markdown, { plugins: source.typeset ? [typeset()] : [] });
    const first = await Promise.all(sources.map(parse));
    let drop = (_index: number) => {};
    let replace = (_index: number, _value: (typeof first)[number]) => {};
    function Page() {
      const [dropped, setDropped] = useState<number[]>([]);
      const [values, setValues] = useState(first);
      drop = (index) => setDropped((list) => [...list, index]);
      replace = (index, value) =>
        setValues((list) => list.map((old, at) => (at === index ? value : old)));
      return values.map((value, index) =>
        dropped.includes(index)
          ? null
          : createElement(
              "section",
              { key: index },
              createElement(MarkdownDocument, { value, components }),
            ),
      );
    }
    // StrictMode runs every effect twice in development, which the bundle is built for.
    createRoot(host).render(createElement(StrictMode, null, createElement(Page)));
    return {
      drop: (index) => drop(index),
      update: async (index, markdown) =>
        replace(index, await parse({ ...sources[index], markdown })),
    };
  },
};
