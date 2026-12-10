// @vitest-environment happy-dom
import { createHtmlRenderer } from "@comark/html";
import { afterEach, expect, it } from "vite-plus/test";
import files, { components } from "../src/html.ts";
import { css, start } from "../src/client.ts";

const source = [
  "::files",
  "```md [a.md]",
  "# A",
  "```",
  "",
  "```ts [src/b.ts]",
  "export const b = 1;",
  "```",
  "::",
].join("\n");

let stop = () => {};
afterEach(() => {
  stop();
  document.body.innerHTML = "";
});

it("shows the file whose row is clicked and marks the row", async () => {
  const html = await createHtmlRenderer({ plugins: [files()], components })(source);
  document.body.innerHTML = html.replace(/<style[^>]*>.*?<\/style><script>.*?<\/script>/s, "");
  stop = start(css);
  expect(document.documentElement.hasAttribute("data-browser-ready")).toBe(true);
  const shown = () =>
    [...document.querySelectorAll("[data-panel]:not([data-inactive])")].map((panel) =>
      panel.getAttribute("data-path"),
    );
  expect(shown()).toEqual(["a.md"]);
  document.querySelector<HTMLAnchorElement>('a[data-file="file-2"]')!.click();
  expect(shown()).toEqual(["src/b.ts"]);
  expect(document.querySelector("[aria-current=page]")?.getAttribute("data-file")).toBe("file-2");
  stop();
  stop = () => {};
  expect(document.documentElement.hasAttribute("data-browser-ready")).toBe(false);
});
