import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { ComarkEditor } from "../../src/editor-react.ts";

export const render = (markdown: string) =>
  renderToString(createElement(ComarkEditor, { markdown, onChange: () => {} }));
