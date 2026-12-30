import { rawText } from "../../../shared/text.ts";

/** The problems the plugins wrote to `meta.issues`, each a sentence. Anything there that isn't text is skipped. */
export function issuesOf(meta: { issues?: unknown } | undefined): string[] {
  const issues = meta?.issues;
  return Array.isArray(issues) ? issues.flatMap((issue) => rawText(issue) || []) : [];
}
