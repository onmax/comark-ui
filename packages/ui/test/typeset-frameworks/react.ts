import { MarkdownDocument } from "@comark/react";
import { parseMarkdown } from "comark";
import { createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { typeset } from "../../src/typeset.ts";
import { components } from "../../src/react-typeset.ts";
import type { Fixture } from "./types.ts";

export const fixture: Fixture = {
  async mount(host, sources) {
    const values = await Promise.all(
      sources.map((source) =>
        parseMarkdown(source.markdown, { plugins: source.typeset ? [typeset()] : [] }),
      ),
    );
    let drop = (_index: number) => {};
    function Page() {
      const [dropped, setDropped] = useState<number[]>([]);
      drop = (index) => setDropped((list) => [...list, index]);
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
    createRoot(host).render(createElement(Page));
    return { drop: (index) => drop(index) };
  },
};
