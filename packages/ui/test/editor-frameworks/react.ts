import { createElement, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { ComarkEditor } from "../../src/editor-react.ts";
import { components, decorate, editorIn, type Fixture, upload } from "./types.ts";

// React 19 only runs the double mount of StrictMode in development, so the bundle is built for it.
export const fixture: Fixture = {
  upload,
  decorate,
  mount(host, { markdown, strict, delay = 0 }) {
    const root = createRoot(host);
    let value = markdown;
    let changes = 0;
    let setValue: (next: string) => void = () => {};
    // A parent as an app writes it: the Markdown is state, and an edit sets it.
    function Parent() {
      const [text, setText] = useState(markdown);
      value = text;
      setValue = setText;
      return createElement(ComarkEditor, {
        markdown: text,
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
          if (delay) setTimeout(() => setText(next), delay);
          else setText(next);
        },
      });
    }
    const parent = createElement(Parent);
    root.render(strict ? createElement(StrictMode, null, parent) : parent);
    return {
      editor: () => editorIn(host),
      markdown: () => value,
      set: (next) => setValue(next),
      changes: () => changes,
      unmount: () => root.unmount(),
    };
  },
};
