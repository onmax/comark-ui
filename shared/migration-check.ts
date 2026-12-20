interface MigrationFinding<Code extends string> {
  code: Code;
  params: Record<string, unknown> & { at: string };
  file: string;
  line: number;
  edit?: { source: string; start: number; end: number; text: string };
}

/** The one span where `after` differs from `before`, so an editor replaces only what changed. */
function textEdit(before: string, after: string) {
  let start = 0;
  while (start < before.length && before[start] === after[start]) start++;
  let tail = 0;
  while (
    tail < before.length - start &&
    tail < after.length - start &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail++;
  return {
    source: before,
    start,
    end: before.length - tail,
    text: after.slice(start, after.length - tail),
  };
}

const listLines = (lines: readonly number[]): string =>
  `${lines.slice(0, 8).join(", ")}${lines.length > 8 ? ", …" : ""}`;

export function addRewriteFindings<Code extends string>(
  findings: MigrationFinding<Code>[],
  file: string,
  source: string,
  result: {
    code: string;
    rewrites: readonly { line: number; rewritten: boolean; reason?: string }[];
  },
  codes: { rewritten: Code; left: Code },
): void {
  const rewritten = result.code === source ? undefined : textEdit(source, result.code);
  for (const rewrite of result.rewrites) {
    const at = `${file}:${rewrite.line}`;
    findings.push(
      rewrite.rewritten
        ? { code: codes.rewritten, params: { at }, file, line: rewrite.line, edit: rewritten }
        : {
            code: codes.left,
            params: { at, reason: rewrite.reason ?? "" },
            file,
            line: rewrite.line,
          },
    );
  }
}

export function addContentFindings<Code extends string>(
  findings: MigrationFinding<Code>[],
  file: string,
  source: string,
  result: { markdown: string; changes: readonly { line: number }[]; skipped: readonly number[] },
  missing: readonly string[],
  codes: { content: Code; skipped: Code },
): void {
  const { markdown, changes, skipped } = result;
  if (skipped.length)
    findings.push({
      code: codes.skipped,
      params: { at: `${file}:${skipped[0]}`, count: skipped.length, lines: listLines(skipped) },
      file,
      line: skipped[0]!,
    });
  if (!changes.length) return;
  const lines = [...new Set(changes.map((change) => change.line))];
  findings.push({
    code: codes.content,
    params: {
      at: `${file}:${lines[0]}`,
      count: changes.length,
      lines: listLines(lines),
      missing: missing.join(", "),
    },
    file,
    line: lines[0]!,
    // `content --write` refuses while a syntax plugin is missing, since the escapes would break its syntax.
    edit: missing.length ? undefined : textEdit(source, markdown),
  });
}
