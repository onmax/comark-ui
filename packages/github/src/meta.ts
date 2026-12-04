export type GitHubMeta = {
  /** One readable sentence per problem with a callout or the `references` options. Other plugins add theirs too. */
  issues: string[];
  /** The comark-linter rule of each issue, by its sentence, so the linter reports it under its own code. */
  issueRules: Record<string, string>;
};

export type Issue = { rule: `comark/github/${string}`; message: string };

export { report } from "../../../shared/issues.ts";
