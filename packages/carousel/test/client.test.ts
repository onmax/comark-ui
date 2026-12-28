// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { start } from "../src/client.ts";

const carousel =
  '<div class="cc"><div class="cc-track"><div class="cc-slide">1</div><div class="cc-slide">2</div></div></div>';
const stops: (() => void)[] = [];
const mount = () => stops.push(start(""));

afterEach(() => {
  vi.restoreAllMocks();
  for (const stop of stops.splice(0)) stop();
});

describe("comark-carousel start", () => {
  it("observes every track at once, then once more for the carousels that mount with it", async () => {
    document.body.innerHTML = carousel.repeat(20);
    const observed = vi.spyOn(ResizeObserver.prototype, "observe");
    mount();
    expect(observed).toHaveBeenCalledTimes(20);
    observed.mockClear();
    for (let at = 1; at < 20; at++) mount();
    await Promise.resolve();
    expect(observed).toHaveBeenCalledTimes(20);
  });

  it("observes nothing when the last one stops before the scan", async () => {
    document.body.innerHTML = carousel;
    mount();
    const observed = vi.spyOn(ResizeObserver.prototype, "observe");
    mount();
    for (const stop of stops.splice(0)) stop();
    await Promise.resolve();
    expect(observed).not.toHaveBeenCalled();
  });
});
