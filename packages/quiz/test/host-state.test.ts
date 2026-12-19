// @vitest-environment happy-dom
import { expect, it } from "vite-plus/test";
import { script } from "../src/script.ts";
import { icons } from "../src/icons.ts";
import { DEFAULT_LABELS } from "../src/labels.ts";

it("keeps the answer from localStorage when the host sends the same one", async () => {
  document.body.innerHTML = `<div class="cqz" data-quiz-id="q" data-quiz-kind="question">
    <div class="cqz-options">
      <label class="cqz-option" data-key="a" data-correct><input class="cqz-input" type="radio" name="q"><span class="cqz-label">Yes</span></label>
      <label class="cqz-option" data-key="b"><input class="cqz-input" type="radio" name="q"><span class="cqz-label">No</span></label>
    </div>
    <div class="cqz-actions"><button class="cqz-button" data-action="check">Check</button></div>
    <template class="cqz-end"></template></div>`;
  const el = document.querySelector(".cqz") as HTMLElement;
  localStorage.setItem(
    `comark-quiz:${location.pathname}:q`,
    JSON.stringify({ choice: ["a"], correct: true }),
  );
  script({ labels: DEFAULT_LABELS, icons, noteLength: 500 } as never);
  await new Promise((r) => setTimeout(r, 20));
  expect(el.dataset.state).toBe("correct");
  window.__comarkQuiz!.apply({ answers: { q: { choice: ["a"], correct: true } } });
  expect(el.dataset.state).toBe("correct");
});
