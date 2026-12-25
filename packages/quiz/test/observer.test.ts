// @vitest-environment happy-dom
import { expect, it, vi } from "vite-plus/test";
import { script } from "../src/script.ts";
import { icons } from "../src/icons.ts";
import { DEFAULT_LABELS } from "../src/labels.ts";

const parts = {
  options: (id: string) => {
    const el = document.createElement("div");
    el.className = "cqz-options";
    el.innerHTML = `<label class="cqz-option" data-key="a" data-correct><input class="cqz-input" type="radio" name="${id}"><span class="cqz-label">Yes</span></label>`;
    return el;
  },
  actions: () => {
    const el = document.createElement("div");
    el.className = "cqz-actions";
    el.innerHTML = `<button class="cqz-button" data-action="check">Check</button>`;
    return el;
  },
  end: () => {
    const el = document.createElement("template");
    el.className = "cqz-end";
    return el;
  },
};

const root = (id: string) => {
  const el = document.createElement("div");
  el.className = "cqz";
  el.dataset.quizId = id;
  el.dataset.quizKind = "question";
  return el;
};
const whole = (id: string) => {
  const el = root(id);
  el.append(parts.options(id), parts.actions(), parts.end());
  return el;
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const ids = () => window.__comarkQuiz!.ids().toSorted();

it("sets up blocks that arrive after the script, however they arrive", async () => {
  script({ labels: DEFAULT_LABELS, icons, noteLength: 500 } as never);
  await settle();
  expect(ids()).toEqual([]);

  const streamed = root("streamed");
  document.body.append(streamed);
  streamed.append(parts.options("streamed"));
  await settle();
  expect(ids()).toEqual([]);
  streamed.append(parts.actions());
  await settle();
  expect(ids()).toEqual(["streamed"]);

  document.body.append(whole("whole"));
  const wrapper = document.createElement("section");
  wrapper.append(document.createElement("p"), whole("wrapped"));
  document.body.append(wrapper);
  await settle();
  expect(ids()).toEqual(["streamed", "whole", "wrapped"]);

  const moved = document.body.querySelector<HTMLElement>("[data-quiz-id=whole]")!;
  const target = document.createElement("div");
  document.body.append(target);
  target.append(moved);
  await settle();
  expect(ids()).toEqual(["streamed", "whole", "wrapped"]);
  expect(moved.dataset.state).toBeDefined();

  moved.remove();
  await settle();
  expect(ids()).toEqual(["streamed", "wrapped"]);
});

it("scans only what was added when a page grows after its quiz", async () => {
  const spy = vi.spyOn(Element.prototype, "querySelectorAll");
  try {
    const page = document.createElement("main");
    document.body.append(page);
    page.append(whole("first"));
    await settle();
    spy.mockClear();

    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 300; i++) fragment.append(document.createElement("p"));
    page.append(fragment);
    for (let i = 0; i < 50; i++) page.append(document.createElement("p"));
    page.append(whole("last"));
    await settle();

    expect(ids()).toContain("last");
    const scanned = spy.mock.contexts.map((el) => (el as Element).childElementCount);
    expect(Math.max(...scanned)).toBeLessThan(10);
  } finally {
    spy.mockRestore();
  }
});
