import { defineComarkPlugin } from "comark";
import { checkPulls, splitFences } from "./pull.ts";
import { check } from "./read.ts";

export type { Diff, DiffRow } from "./read.ts";
export type { Pull, PullFile, PullRow, PullScope } from "./pull.ts";

export type DiffMeta = {
  /** One readable sentence per problem, naming its block and the fix. Empty when the document is valid. Other plugins add theirs too. */
  issues: string[];
  /** The comark-linter rule of each issue, by its sentence, so the linter reports it under its own code. */
  issueRules: Record<string, string>;
};

/**
 * Checks `::diff` and `::pull` blocks while parsing and adds every problem to `meta.issues`, so a host can reject a
 * document before publishing it. It also splits the git diff inside each `::pull` into a code block per file, in that
 * file's language, so list it before `shiki` or after: either way Shiki highlights each file's code.
 */
export default defineComarkPlugin<void, DiffMeta>(() => ({
  name: "comark-diff",
  // Before any `post`, so Shiki reads each file's code without git's signs.
  markdownItPost(state) {
    splitFences(state.tokens);
  },
  post(state) {
    const { tree } = state;
    const found = checkPulls(
      tree.nodes,
      check(tree.nodes, { frontmatter: tree.frontmatter, meta: tree.meta, data: {}, props: {} }),
    );
    // Several plugins report into the same list, so each one appends.
    tree.meta.issues = [...(tree.meta.issues ?? []), ...found.map((issue) => issue.message)];
    tree.meta.issueRules = {
      ...tree.meta.issueRules,
      ...Object.fromEntries(found.map((issue) => [issue.message, issue.rule])),
    };
  },
}));
