// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { join, runScripts } from "../src/html-scripts.ts";
import html from "../src/html.ts";

const { scripts } = html({ outline: { rail: true } });
/** The page's singletons that a script starts. */
const startsOf = (script: string) => [
  ...new Set([...script.matchAll(/window\.(__comark\w+) ?= ?[\w${]/g)].map((match) => match[1]!)),
];
const scriptOf = (...names: string[]) =>
  scripts.find((script) => startsOf(script).join() === names.join())!;

const running = () => {
  const hooks = { watch: vi.fn(), sync: vi.fn(), restore: vi.fn() };
  return { users: 1, stop: vi.fn(), ...hooks };
};
const clear = () => {
  for (const name of Object.keys(window).filter((key) => key.startsWith("__comark")))
    Reflect.deleteProperty(window, name);
};
beforeEach(clear);
afterEach(clear);

it("never joins a script that isn't on the page yet", () => {
  for (const script of scripts) expect(join(script)).toBe(false);
});

it("joins every script that starts once per page, and runs those that set up new blocks or start two", () => {
  const joined: string[] = [];
  const left: string[] = [];
  for (const script of scripts) {
    clear();
    const names = startsOf(script);
    for (const name of names) Reflect.set(window, name, running());
    (join(script) ? joined : left).push(names.join());
  }
  // The calendar and the properties start without one.
  expect(left.toSorted()).toEqual(["", "", "__comarkBrowser,__comarkFiles", "__comarkOutline"]);
  expect(joined).toHaveLength(scripts.length - 4);
});

it("still starts the file browser where only the pull's browser runs", () => {
  Reflect.set(window, "__comarkBrowser", running());
  expect(join(scriptOf("__comarkBrowser", "__comarkFiles"))).toBe(false);
  expect(join(scriptOf("__comarkBrowser"))).toBe(true);
});

it("counts one more user and looks for new blocks as the script itself would", () => {
  const tabs = scriptOf("__comarkTabs");
  const state = running();
  Reflect.set(window, "__comarkTabs", state);
  expect(join(tabs)).toBe(true);
  expect(state.users).toBe(2);
  expect(state.restore).toHaveBeenCalledTimes(1);
  expect(state.stop).not.toHaveBeenCalled();
});

it("runs every other script each time: your own, one that names ours, one with a type or a src", () => {
  const tabs = scriptOf("__comarkTabs");
  Reflect.set(window, "__comarkTabs", running());
  const root = document.createElement("div");
  const add = (text: string, attributes: Record<string, string> = {}) => {
    const script = document.createElement("script");
    script.text = text;
    for (const [name, value] of Object.entries(attributes)) script.setAttribute(name, value);
    root.append(script);
    return script;
  };
  const own = add("window.count = (window.count ?? 0) + 1");
  const named = add("if (window.__comarkTabs) window.seen = 1");
  const typed = add(tabs, { type: "module" });
  const linked = add(tabs, { src: "/tabs.js" });
  const combined = add(`${tabs};window.count=1;`);
  const ours = add(tabs);
  runScripts(root);
  for (const script of [own, named, typed, linked, combined]) expect(script.parentNode).toBeNull();
  expect(ours.parentNode).toBe(root);
  expect(root.querySelectorAll("script")).toHaveLength(6);
});
