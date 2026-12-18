import * as m from "markshape";

/**
 * A check of a schema that falls under a comark-linter rule. A markshape issue doesn't name the check that raised it,
 * so the rule goes in front of the sentence, and `ruled()` takes it off again.
 */
export function rule<I>(
  id: string,
  check: (value: I) => boolean,
  fix: string | ((value: I) => string),
  options?: Parameters<typeof m.custom<I>>[2],
): m.Action<I> {
  return m.custom<I>(
    check,
    (value) => `${id} ${typeof fix === "function" ? fix(value) : fix}`,
    options,
  );
}

/** The rule and the sentence of an issue that a `rule()` raised. */
export function ruled(issue: m.Issue): [id: string, sentence: string] {
  const fix = issue.fix ?? "";
  const at = fix.indexOf(" ");
  return [fix.slice(0, at), fix.slice(at + 1)];
}
