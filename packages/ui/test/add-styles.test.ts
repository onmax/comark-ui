// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vite-plus/test";
import { addStyles } from "../../../shared/styles.ts";

const styles = (name: string) => document.head.querySelectorAll(`style[data-comark-${name}]`);
/** happy-dom has no `document.fonts`. */
const fonts = new Set<{ family: string }>();
Object.defineProperty(document, "fonts", { value: fonts, configurable: true });
afterEach(() => vi.restoreAllMocks());

it("adds the styles once, searches the page once, and adds them again after they are removed", () => {
  const search = vi.spyOn(document, "querySelector");
  for (let i = 0; i < 5; i++) addStyles("one", ".one{}");
  expect(styles("one")).toHaveLength(1);
  expect(search).toHaveBeenCalledTimes(1);
  styles("one")[0]!.remove();
  addStyles("one", ".one{}");
  expect(styles("one")).toHaveLength(1);
});

it("finds the page's own style or sheet, and adds the styles once that sheet is gone", () => {
  const own = document.createElement("style");
  own.setAttribute("data-comark-two", "");
  document.body.append(own);
  addStyles("two", ".two{}");
  expect(styles("two")).toHaveLength(0);

  const face = { family: '"~three~"' };
  fonts.add(face);
  const search = vi.spyOn(document, "querySelector");
  addStyles("three", ".three{}");
  addStyles("three", ".three{}");
  expect(styles("three")).toHaveLength(0);
  expect(search).not.toHaveBeenCalled();
  fonts.delete(face);
  addStyles("three", ".three{}");
  expect(styles("three")).toHaveLength(1);
});
