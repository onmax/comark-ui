// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { start } from "../src/client.ts";

const group = (sync = ' data-tabs-sync="os"') =>
  `<div class="ct"${sync}><div class="ct-list"><button role="tab" aria-selected="true">A</button><button role="tab" aria-selected="false">B</button></div><div class="ct-panel">a</div><div class="ct-panel" data-inactive>b</div></div>`;
const onB = () => document.querySelectorAll('[role=tab]:last-child[aria-selected="true"]').length;
const stops: (() => void)[] = [];
const mount = () => stops.push(start(""));

beforeEach(() => localStorage.setItem("comark-tabs:os", "B"));
afterEach(() => {
  vi.restoreAllMocks();
  for (const stop of stops.splice(0)) stop();
  localStorage.clear();
});

describe("comark-tabs start", () => {
  it("restores every group at once, then scans the page once more for the groups that mount with it", async () => {
    document.body.innerHTML = group().repeat(20);
    const scans = vi.spyOn(document, "querySelectorAll");
    mount();
    expect(onB()).toBe(20);
    scans.mockClear();
    for (let at = 1; at < 20; at++) mount();
    await Promise.resolve();
    expect(scans).toHaveBeenCalledTimes(1);
  });

  it("restores a group that changed in place when a later one starts", async () => {
    document.body.innerHTML = group() + group("");
    mount();
    expect(onB()).toBe(1);
    document.querySelector(".ct:not([data-tabs-sync])")!.setAttribute("data-tabs-sync", "os");
    mount();
    await Promise.resolve();
    expect(onB()).toBe(2);
  });

  it("leaves the groups alone when the last one stops before the scan", async () => {
    document.body.innerHTML = group("");
    mount();
    document.querySelector(".ct")!.setAttribute("data-tabs-sync", "os");
    mount();
    for (const stop of stops.splice(0)) stop();
    await Promise.resolve();
    expect(onB()).toBe(0);
  });
});
