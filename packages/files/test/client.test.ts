// @vitest-environment happy-dom
import { createHtmlRenderer } from "@comark/html";
import { afterEach, expect, it, vi } from "vite-plus/test";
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
let events: AbortController;

const shown = () =>
  [...document.querySelectorAll("[data-panel]:not([data-inactive])")].map((panel) =>
    panel.getAttribute("data-path"),
  );

async function mount(markdown = source, beforeStart?: () => void) {
  const html = await createHtmlRenderer({ plugins: [files()], components })(markdown);
  document.body.innerHTML = html.replace(/<style[^>]*>.*?<\/style><script>.*?<\/script>/s, "");
  events = new AbortController();
  const selected: unknown[] = [];
  document.addEventListener(
    "comark:select",
    (event) => selected.push((event as CustomEvent).detail),
    { signal: events.signal },
  );
  beforeStart?.();
  stop = start(css);
  return selected;
}
afterEach(() => {
  events?.abort();
  stop();
  stop = () => {};
  document.body.innerHTML = "";
  history.replaceState(null, "", location.pathname);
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

it("scrolls only on a change from the sticky tree, not when a host reveals a file", async () => {
  await mount();
  const browser = document.querySelector<HTMLElement>(".cfs-body")!;
  const tree = browser.querySelector("nav")!;
  browser.getBoundingClientRect = () => new DOMRect(0, -1200);
  tree.getBoundingClientRect = () => new DOMRect(0, 16);
  const second = browser.querySelector<HTMLElement>('[data-path="src/b.ts"]')!;
  const scroll = vi.fn();
  second.scrollIntoView = scroll;
  second.querySelector("pre")!.dispatchEvent(new Event("comark:reveal", { bubbles: true }));
  expect(shown()).toEqual(["src/b.ts"]);
  expect(scroll).not.toHaveBeenCalled();

  browser.querySelector<HTMLAnchorElement>('a[data-file="file-1"]')!.click();
  const row = browser.querySelector<HTMLAnchorElement>('a[data-file="file-2"]')!;
  row.click();
  row.click();
  expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: "start" });
});

it("measures the revealed header before the browser scrolls to its fragment", async () => {
  await mount();
  const second = document.querySelector<HTMLElement>('[data-path="src/b.ts"]')!;
  Object.defineProperty(second.querySelector(".cfs-head"), "offsetHeight", { value: 95 });
  const target = second.querySelector("pre")!;
  target.id = "line-in-b";
  const scroll = vi.fn(() => {
    expect(second.style.getPropertyValue("--_cfs-head-height")).toBe("95px");
  });
  target.scrollIntoView = scroll;
  history.replaceState(null, "", "#line-in-b");
  window.dispatchEvent(new HashChangeEvent("hashchange"));
  expect(scroll).toHaveBeenCalledOnce();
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
  history.replaceState(null, "", `#${hidden.id}`);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
  expect(shown()).toEqual(["src/b.ts"]);
  expect(selected).toEqual([{ path: "src/b.ts", id: hidden.id }]);
});

async function mountNested() {
  const selected = await mount(`${source}\n\n${source}`, () => {
    const [outer, inner] = document.querySelectorAll("[data-browser]");
    outer!.querySelector('[data-path="src/b.ts"]')!.append(inner!);
  });
  const inner = document.querySelector("[data-browser] [data-browser]")!;
  return { selected, inner, outerHidden: inner.parentElement! };
}

it("keeps a reveal inside its nearest browser", async () => {
  const { selected, outerHidden, inner } = await mountNested();
  inner.querySelector("nav a")!.dispatchEvent(new Event("comark:reveal", { bubbles: true }));
  expect(outerHidden.hasAttribute("data-inactive")).toBe(true);
  expect(selected).toEqual([]);
});

it("opens every enclosing file when the address links inside a nested browser", async () => {
  const { selected, outerHidden, inner } = await mountNested();
  const innerHidden = inner.querySelector('[data-path="src/b.ts"]')!;
  const target = innerHidden.querySelector("pre")!;
  target.id = "nested-line";
  history.replaceState(null, "", `#${target.id}`);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
  expect(shown()).toEqual(["src/b.ts", "src/b.ts"]);
  expect(selected).toEqual([
    { path: "src/b.ts", id: outerHidden.id },
    { path: "src/b.ts", id: innerHidden.id },
  ]);
});

it("handles host reveals in response to a selection on load", async () => {
  const selected = await mount(source, () => {
    const first = document.querySelector('[data-path="a.md"]')!;
    const second = document.querySelector('[data-path="src/b.ts"]')!;
    history.replaceState(null, "", `#${second.id}`);
    document.addEventListener(
      "comark:select",
      () => first.dispatchEvent(new Event("comark:reveal", { bubbles: true })),
      { once: true, signal: events.signal },
    );
  });
  expect(shown()).toEqual(["a.md"]);
  expect(selected).toEqual(
    ["src/b.ts", "a.md"].map((path) => ({
      path,
      id: document.querySelector(`[data-path="${path}"]`)!.id,
    })),
  );
});
