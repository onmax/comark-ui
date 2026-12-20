export const SKILL =
  "Agents: the comark-ui skill (`npx skills add onmax/comark-ui`) covers Comark's blocks and plugins.";

export interface Where {
  /** `file:line`, for the sentence. */
  at: string;
}
export interface Plugin extends Where {
  plugin: string;
}

export function contentDiagnostic<Renderer extends string>(renderer: Renderer) {
  return {
    ruleId: `${renderer}-to-comark/content`,
    severity: "warn",
    why: (p: Where & { count: number; lines: string }) =>
      `${p.at} has ${p.count} ${p.count === 1 ? "spot" : "spots"} Comark would read differently from ${renderer}, on lines ${p.lines}.`,
    fix: (p: Where & { missing?: string }) =>
      p.missing
        ? `Install the project's dependencies first: ${p.missing} couldn't be loaded, and without it the rewrite would escape the syntax it adds. Then run \`${renderer}-to-comark content "${p.at.replace(/:\d+$/, "")}" --write\`.`
        : `Run \`${renderer}-to-comark content "${p.at.replace(/:\d+$/, "")}" --write\`; ${renderer} renders the rewritten file exactly as before.`,
  } as const;
}
