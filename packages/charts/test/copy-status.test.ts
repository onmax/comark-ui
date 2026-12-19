// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vite-plus/test";
import { start } from "../src/client.ts";

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

it("a second copy inside the first one's 1.5 seconds keeps its own full 1.5 seconds", async () => {
  vi.useFakeTimers();
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: () => Promise.resolve() },
    configurable: true,
  });
  document.body.innerHTML =
    '<figure class="cch"><span class="cch-status"></span><button class="cch-copy-main" data-chart-copy="markdown"></button><div class="cch-data"><table><tr><td>a</td></tr></table></div></figure>';
  const stop = start("");
  const button = document.querySelector<HTMLElement>("[data-chart-copy]")!;
  const status = document.querySelector(".cch-status")!;
  button.click();
  await vi.advanceTimersByTimeAsync(1000);
  button.click();
  await vi.advanceTimersByTimeAsync(1000);
  expect(status.textContent).toBe("Copied as Markdown");
  await vi.advanceTimersByTimeAsync(600);
  expect(status.textContent).toBe("");
  stop();
});
