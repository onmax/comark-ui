// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { controls, start } from "../src/client.ts";

const player = `<span class="cm cm-audio"><audio></audio><span class="cm-bar">${controls("audio")}</span></span>`;
const ready = () => document.querySelectorAll("[data-media-ready]").length;
const stops: (() => void)[] = [];
const mount = () => stops.push(start(""));

afterEach(() => {
  vi.restoreAllMocks();
  for (const stop of stops.splice(0)) stop();
});

describe("comark-media start", () => {
  it("readies every player at once, then scans the page once more for the players that mount with it", async () => {
    document.body.innerHTML = player.repeat(20);
    const queries = vi.spyOn(document, "querySelectorAll");
    // happy-dom looks up a radio's group through the same method.
    const scans = () => queries.mock.calls.filter(([query]) => query === ".cm-audio,.cm-video");
    mount();
    expect(ready()).toBe(20);
    queries.mockClear();
    for (let at = 1; at < 20; at++) mount();
    await Promise.resolve();
    expect(scans()).toHaveLength(1);
  });

  it("readies a player that changed in place when a later one starts", async () => {
    document.body.innerHTML = player + player.replace("cm-audio", "");
    mount();
    expect(ready()).toBe(1);
    document.querySelector(".cm:not(.cm-audio)")!.classList.add("cm-audio");
    mount();
    await Promise.resolve();
    expect(ready()).toBe(2);
  });

  it("leaves the players alone when the last one stops before the scan", async () => {
    document.body.innerHTML = player;
    mount();
    mount();
    for (const stop of stops.splice(0)) stop();
    await Promise.resolve();
    expect(ready()).toBe(0);
  });
});
