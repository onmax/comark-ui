import { defineComarkPlugin } from "comark";
import type { QuizLabels } from "./labels.ts";
import { transform } from "./read.ts";
import { report } from "../../../shared/issues.ts";
import { dataOf } from "../../../shared/props.ts";

export { DEFAULT_LABELS } from "./labels.ts";
export type { QuizLabels } from "./labels.ts";

export type QuizOptions = {
  /** The words the blocks show, such as `{ check: "Comprobar" }`. Each one left out keeps its English default. */
  labels?: Partial<QuizLabels>;
  /**
   * Gives every poll and question a note field that is open from the start, so a reader can write their own answer
   * instead of, or as well as, picking an option. A block's `note="false"` leaves its field out.
   */
  writeIn?: boolean;
};

export type QuizMeta = {
  /** One readable sentence per problem with a `::question`, `::poll`, or `::recall`. Empty when there are none. */
  issues: string[];
  /** The comark-linter rule of each issue, by its sentence, so the linter reports it under its own code. */
  issueRules: Record<string, string>;
};

/**
 * Reads `::question`, `::poll`, and `::recall` blocks: the prompt, the task-list options with their `>` rationales,
 * and the slots. Each option gets a key from its text, a question's options are shuffled the same way on every render,
 * and questions and recall cards are numbered in document order. Problems are added to `meta.issues`.
 */
export default defineComarkPlugin<QuizOptions, QuizMeta>((options = {}) => {
  const labels =
    options.labels && Object.keys(options.labels).length ? { ...options.labels } : undefined;
  return {
    name: "comark-quiz",
    post(state) {
      const { tree } = state;
      const found = transform(tree.nodes, dataOf(tree), state.markdown, labels, options.writeIn);
      report(tree.meta, found);
    },
  };
});
