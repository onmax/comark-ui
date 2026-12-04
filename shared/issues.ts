/** A problem a plugin found, as the sentence the author reads and the comark-linter rule that reports it. */
export type Issue<Rule extends string = string> = { rule: Rule; message: string };

/**
 * Adds `issues` to the document's `meta.issues`, and each one's rule to `meta.issueRules`. Several plugins report into
 * one document, so this appends and never replaces.
 */
export function report(
  meta: { issues?: string[]; issueRules?: Record<string, string> },
  issues: readonly Issue[],
) {
  meta.issues = [...(meta.issues ?? []), ...issues.map((issue) => issue.message)];
  meta.issueRules = {
    ...meta.issueRules,
    ...Object.fromEntries(issues.map((issue) => [issue.message, issue.rule])),
  };
}
