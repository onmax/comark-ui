import { MarkdownDocument } from "@comark/react";
import { parseMarkdown } from "comark";
import { createElement, StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { typeset } from "../../../src/typeset.ts";
import { components } from "../../../src/react-typeset.ts";
const make = async () => {
  const values = await Promise.all(
    [0, 1, 2].map((i) => parseMarkdown(`# T${i}\n\nbody`, { plugins: [typeset()] })),
  );
  return () =>
    values.map((value, i) =>
      createElement("section", { key: i }, createElement(MarkdownDocument, { value, components })),
    );
};
export const render = async () => renderToString(createElement("div", null, ...(await make())()));
export const hydrate = async (host: HTMLElement) => {
  hydrateRoot(
    host,
    createElement(StrictMode, null, createElement("div", null, ...(await make())())),
  );
};
