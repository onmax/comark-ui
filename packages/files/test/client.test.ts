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

const shown = () =>
  [...document.querySelectorAll("[data-panel]:not([data-inactive])")].map((panel) =>
    panel.getAttribute("data-path"),
  );

async function mount() {
  const html = await createHtmlRenderer({ plugins: [files()], components })(source);
  document.body.innerHTML = html.replace(/<style[^>]*>.*?<\/style><script>.*?<\/script>/s, "");
  stop = start(css);
  const selected: unknown[] = [];
  document.addEventListener("comark:select", (event) =>
    selected.push((event as CustomEvent).detail),
  );
  return selected;
}
afterEach(() => {
  stop();
  document.body.innerHTML = "";
});

it("shows the file whose row is clicked and marks the row", async () => {
  await mount();
  expect(document.documentElement.hasAttribute("data-browser-ready")).toBe(true);
  expect(shown()).toEqual(["a.md"]);
  document.querySelector<HTMLAnchorElement>('a[data-file="file-2"]')!.click();
  expect(shown()).toEqual(["src/b.ts"]);
  expect(document.querySelector("[aria-current=page]")?.getAttribute("data-file")).toBe("file-2");
  stop();
  stop = () => {};
  expect(document.documentElement.hasAttribute("data-browser-ready")).toBe(false);
});

it("tells the host which file a click shows, once per change", async () => {
  const selected = await mount();
  const row = document.querySelector<HTMLAnchorElement>('a[data-file="file-2"]')!;
  row.click();
  row.click();
  const id = document.querySelector('[data-path="src/b.ts"]')!.id;
  expect(selected).toEqual([{ path: "src/b.ts", id }]);
});

it("opens the file that holds a revealed element and tells the host", async () => {
  const selected = await mount();
  const hidden = document.querySelector('[data-path="src/b.ts"]')!;
  const line = hidden.querySelector("pre")!;
  line.dispatchEvent(new Event("comark:reveal", { bubbles: true }));
  expect(shown()).toEqual(["src/b.ts"]);
  expect(selected).toEqual([{ path: "src/b.ts", id: hidden.id }]);
  // Revealing what is already shown, or an element outside every browser, changes nothing.
  line.dispatchEvent(new Event("comark:reveal", { bubbles: true }));
  document.body.dispatchEvent(new Event("comark:reveal", { bubbles: true }));
  expect(selected).toHaveLength(1);
});

it("opens the file the address links to", async () => {
  const selected = await mount();
  const hidden = document.querySelector('[data-path="src/b.ts"]')!;
  location.hash = `#${hidden.id}`;
  window.dispatchEvent(new HashChangeEvent("hashchange"));
  expect(shown()).toEqual(["src/b.ts"]);
  expect(selected).toEqual([{ path: "src/b.ts", id: hidden.id }]);
  location.hash = "";
});
