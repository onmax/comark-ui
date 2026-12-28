// @vitest-environment happy-dom
import { createHtmlRenderer } from "@comark/html";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vite-plus/test";
import {
  components,
  DEFAULT_LABELS,
  default as quiz,
  type QuizAnswer,
  type QuizState,
} from "../src/html.ts";
import { icons } from "../src/icons.ts";
import { script } from "../src/script.ts";

const question = (id: string) => `::question{#${id}}
Which callback runs first?

- [x] A promise
  > Microtasks come first.
- [ ] A timeout
  > Timers wait.

#hint
Think about queues.

#explain
The queue empties first.
::`;
const poll = `::poll{#next closes="2030-01-01T00:00:00Z" note="Why?"}
What next?

- [ ] Workers
- [ ] Streams
::`;
const recall = `::recall{#card}
What drains first?

#answer
Microtasks.
::`;
const ids = ["right", "wrong", "shown", "open"];

const block = (id: string) => document.querySelector<HTMLElement>(`[data-quiz-id="${id}"]`)!;
// The right options first, since a question shuffles its rows.
const keys = (id: string) =>
  [...block(id).querySelectorAll<HTMLElement>(".cqz-options>.cqz-option")]
    .toSorted((a, b) => Number("correct" in b.dataset) - Number("correct" in a.dataset))
    .map((option) => option.dataset.key!);
const button = (id: string, action: string) =>
  block(id).querySelector<HTMLElement>(`[data-action="${action}"]`)!;
const text = (id: string, part: string) => block(id).querySelector(`.cqz-${part}`)!.textContent;
const apply = (state: QuizState) => window.__comarkQuiz!.apply(state);
// The blocks whose DOM an update touched.
const touched = (update: () => void) => {
  const observer = new MutationObserver(() => {});
  observer.observe(document.body, {
    attributes: true,
    characterData: true,
    childList: true,
    subtree: true,
  });
  update();
  const nodes = observer.takeRecords().map(({ target }) => target);
  observer.disconnect();
  return [
    ...new Set(
      nodes.map(
        (node) =>
          (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>(".cqz")
            ?.dataset.quizId,
      ),
    ),
  ];
};

let blocks = "";
beforeAll(async () => {
  const html = await createHtmlRenderer({ plugins: [quiz()], components })(
    [...ids.map(question), poll, recall].join("\n\n"),
  );
  blocks = html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "");
});

let saved: Record<string, QuizAnswer> = {};
beforeEach(async () => {
  localStorage.clear();
  document.body.innerHTML = blocks;
  if (!window.__comarkQuiz) script({ labels: DEFAULT_LABELS, icons, noteLength: 500 });
  await expect
    .poll(() => [...ids, "next", "card"].every((id) => block(id).hasAttribute("data-upgraded")))
    .toBe(true);
  const [right, wrong] = keys("right") as [string, string];
  saved = {
    right: { choice: [right], correct: true },
    wrong: { choice: [wrong], correct: false },
    shown: { choice: [], correct: false },
    next: { choice: [keys("next")[1]!], note: "Backpressure" },
    card: { choice: ["knew"] },
  };
});
afterEach(() => vi.restoreAllMocks());

const state = (): QuizState => ({
  answers: saved,
  results: { next: { counts: { [keys("next")[1]!]: 3, [keys("next")[0]!]: 1 }, total: 4 } },
  voting: { open: true },
});
const states = () => [...ids, "next", "card"].map((id) => block(id).dataset.state);
const replayed = ["correct", "incorrect", "revealed", "idle", "voted", "revealed"];

it("replays every saved answer before it reads layout, then lets transitions back", () => {
  const seen: { states: unknown; instant: number }[] = [];
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(() => {
    seen.push({
      states: states(),
      instant: document.querySelectorAll(".cqz[data-instant]").length,
    });
    return 0;
  });
  apply(state());

  expect(seen.length).toBeGreaterThan(0);
  for (const read of seen) expect(read).toEqual({ states: replayed, instant: 6 });
  expect(document.querySelector("[data-instant]")).toBeNull();
  expect(text("right", "said")).toBe("Correct");
  expect(block("wrong").querySelectorAll(".cqz-rationale:not([hidden])")).toHaveLength(1);
  expect(block("shown").querySelectorAll(".cqz-rationale:not([hidden])")).toHaveLength(2);
  expect(block("next").querySelectorAll(".cqz-percent")[1]!.textContent).toBe("75%");
  expect(text("next", "mine")).toContain("Backpressure");
  expect(block("card").dataset.grade).toBe("knew");
});

it("leaves a block alone when the host sends nothing new for it", () => {
  apply(state());
  const input = block("open").querySelector<HTMLInputElement>("input")!;
  input.focus();
  expect(touched(() => apply(structuredClone(state())))).toEqual([]);

  const [right] = keys("wrong");
  saved.wrong = { choice: [right!], correct: true };
  expect(touched(() => apply(state()))).toEqual(["wrong"]);
  expect(block("wrong").dataset.state).toBe("correct");

  const next = state();
  next.results!.next!.voters = { [keys("next")[1]!]: [{ name: "Ada" }] };
  expect(touched(() => apply(next))).toEqual(["next"]);
  expect(text("next", "voter")).toBe("A");
  expect(touched(() => apply({ results: { right: { counts: {}, total: 1 } } }))).toEqual(["right"]);
  expect(touched(() => apply({ voting: { open: true, notice: "Ends soon" } }))).toEqual(["next"]);
  expect(text("next", "notice")).toBe("Ends soon");
  expect(document.activeElement).toBe(input);
});

it("keeps a retry when the host repeats the old answer", () => {
  apply(state());
  button("wrong", "retry").click();
  const input = document.activeElement;
  expect(input).toBe(block("wrong").querySelector("input"));
  expect(touched(() => apply(state()))).toEqual([]);
  expect(block("wrong").dataset.state).toBe("idle");
  expect(document.activeElement).toBe(input);
});

it.each(["correct", "revealed"])(
  "hides a hint closed on a %s question at the next host update, and repaints no other block",
  (result) => {
    apply(state());
    const hint = button("open", "hint");
    const actions = block("open").querySelector(".cqz-actions")!;
    hint.click();
    const [right, wrong] = keys("open");
    const pick = result === "correct" ? right : wrong;
    block("open").querySelector<HTMLElement>(`[data-key="${pick}"] input`)!.click();
    button("open", "check").click();
    if (result === "revealed") button("open", "reveal").click();
    expect(block("open").dataset.state).toBe(result);
    expect(touched(() => apply(state()))).toEqual([]);
    expect(hint.hidden).toBe(false);

    hint.focus();
    hint.click();
    expect(hint.getAttribute("aria-expanded")).toBe("false");
    expect(hint.hidden).toBe(false);
    expect(document.activeElement).toBe(hint);
    expect(actions.hasAttribute("data-empty")).toBe(false);

    expect(touched(() => apply(state()))).toEqual(["open"]);
    expect(hint.hidden).toBe(true);
    expect(actions.hasAttribute("data-empty")).toBe(result === "revealed");
    expect(touched(() => apply(state()))).toEqual([]);
  },
);

it("closes a poll once its deadline passes, though the host repeats itself", () => {
  apply(state());
  expect(block("next").dataset.state).toBe("voted");
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2030-01-01T00:00:01Z"));
  expect(touched(() => apply(state()))).toEqual(["next"]);
  expect(block("next").dataset.state).toBe("closed");
});

it("catches up a block that was off the page when its results came", () => {
  apply(state());
  const el = block("next");
  const [first] = keys("next");
  el.remove();
  const later: QuizState = { results: { next: { counts: { [first!]: 9 }, total: 9 } } };
  apply(later);
  document.body.append(el);
  apply(later);
  expect(el.querySelector(".cqz-percent")!.textContent).toBe("100%");
});
