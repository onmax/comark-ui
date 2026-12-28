// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { start } from "../src/script.ts";

let stop: () => void;
beforeEach(() => {
  document.body.innerHTML = `<div class="page"><main><h2 id="one">One</h2><pre>code</pre><h2 id="two">Two</h2>
    <nav class="cto cto-rail"><button class="cto-title">On this page</button><ul>
      <li><a href="#one">One</a></li><li><a href="#two">Two</a></li></ul></nav></main></div>`;
  stop = start();
});
afterEach(() => {
  stop();
  vi.restoreAllMocks();
});

it("follows the scroll of the page and of a container around the document, not of a block in it", () => {
  const frame = vi.spyOn(globalThis, "requestAnimationFrame").mockReturnValue(0);
  const scroll = (target: Node) => target.dispatchEvent(new Event("scroll"));

  scroll(document.querySelector("pre")!);
  scroll(document.querySelector(".cto-rail > ul")!);
  expect(frame).not.toHaveBeenCalled();
  scroll(document.querySelector(".page")!);
  expect(frame).toHaveBeenCalledTimes(1);
  scroll(document);
  expect(frame).toHaveBeenCalledTimes(2);
});
