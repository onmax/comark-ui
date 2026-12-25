import { createElement, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { ComarkEditor } from "../../src/editor-react.ts";
import { components, editorIn, type Fixture, upload } from "./types.ts";

// React 19 only runs the double mount of StrictMode in development, so the bundle is built for it.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false;

export const fixture: Fixture = {
  upload,
  mount(host, { markdown, strict }) {
    const root = createRoot(host);
    let value = markdown;
    let changes = 0;
    const draw = () => {
      const editor = createElement(ComarkEditor, {
        markdown: value,
        components,
        field: ({ prop, update }) =>
          prop.type === "image"
            ? createElement(
                "button",
                { className: "pick", type: "button", onClick: () => update("picked.png") },
                "Pick",
              )
            : undefined,
        onChange: (next: string) => {
          changes++;
          value = next;
          draw();
        },
      });
      flushSync(() => root.render(strict ? createElement(StrictMode, null, editor) : editor));
    };
    draw();
    return {
      editor: () => editorIn(host),
      markdown: () => value,
      set: (next) => {
        value = next;
        draw();
      },
      changes: () => changes,
      unmount: () => root.unmount(),
    };
  },
};
