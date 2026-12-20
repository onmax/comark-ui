import { styleText } from "node:util";

type AnsiColors = Record<
  "red" | "yellow" | "cyan" | "gray" | "bold" | "dim",
  (text: string) => string
>;

interface ReportFinding<Code extends string> {
  code: Code;
  params: Record<string, unknown> & { at: string };
  file: string;
  line: number;
}

interface ReportDiagnostic {
  why: string;
  fix?: string;
  docs?: string;
}

interface MigrationReportConfig<
  Code extends string,
  Finding extends ReportFinding<Code>,
  Diagnostic extends ReportDiagnostic,
> {
  tool: string;
  catalog: Readonly<Record<Code, { readonly ruleId: string; readonly severity: "warn" | "info" }>>;
  diagnostics: Readonly<Record<Code, (params: never) => Diagnostic>>;
  formatDiagnostic: (diagnostic: Diagnostic) => string;
  ansiFormatter: (colors: AnsiColors) => (diagnostic: Diagnostic) => string;
  notMigrated: readonly (readonly [Code, string | ((count: number) => string)])[];
  content: {
    code: Code;
    target: (findings: Finding[], root: string, quoted: (path: string) => string) => string;
    note: string;
  };
  rewrite: { code: Code; label: string };
}

const ORDER = { warn: 0, info: 1 };

/** Shared diagnostic formatting for the migration CLIs: warnings first, JSON or ANSI output, and next steps. */
export function createMigrationReport<
  Code extends string,
  Finding extends ReportFinding<Code>,
  Diagnostic extends ReportDiagnostic,
>(config: MigrationReportConfig<Code, Finding, Diagnostic>) {
  const ansi = config.ansiFormatter({
    red: (text) => styleText("red", text),
    yellow: (text) => styleText("yellow", text),
    cyan: (text) => styleText("cyan", text),
    gray: (text) => styleText("gray", text),
    bold: (text) => styleText("bold", text),
    dim: (text) => styleText("dim", text),
  });

  function toDiagnostic(finding: Finding): Diagnostic {
    // SAFETY: check() gives each finding the params its code's diagnostic reads.
    const params = { ...finding.params, sources: [`${finding.file}:${finding.line}`] } as never;
    return config.diagnostics[finding.code](params);
  }

  function formatFindings(
    findings: Finding[],
    options: { json?: boolean; color?: boolean; verbose?: boolean; root?: string } = {},
  ): string {
    const root = options.root ?? ".";
    const quoted = (path: string) => JSON.stringify(path);
    const sorted = [...findings].sort(
      (a, b) => ORDER[config.catalog[a.code].severity] - ORDER[config.catalog[b.code].severity],
    );
    if (options.json) {
      return JSON.stringify(
        sorted.map((finding) => {
          const diagnostic = toDiagnostic(finding);
          return {
            code: finding.code,
            severity: config.catalog[finding.code].severity,
            rule: config.catalog[finding.code].ruleId,
            file: finding.file,
            line: finding.line,
            files: finding.params.files,
            why: diagnostic.why,
            fix: diagnostic.fix,
            docs: diagnostic.docs,
          };
        }),
        null,
        2,
      );
    }
    const format = options.color ? ansi : config.formatDiagnostic;
    // Info findings are the plan; without --verbose they're summed up so the warnings stay readable.
    const shown = options.verbose
      ? sorted
      : sorted.filter((finding) => config.catalog[finding.code].severity !== "info");
    const count = (code: Code) => findings.filter((finding) => finding.code === code).length;
    const warnings = findings.filter((f) => config.catalog[f.code].severity === "warn").length;
    const left = config.notMigrated.flatMap(([code, describe]) => {
      const total = count(code);
      return total ? [typeof describe === "function" ? describe(total) : describe] : [];
    });
    const contentCount = count(config.content.code);
    const rewriteCount = count(config.rewrite.code);
    const next = [
      contentCount &&
        `${config.tool} content ${config.content.target(findings, root, quoted)} --write   # ${contentCount} ${config.content.note}`,
      rewriteCount &&
        `${config.tool} rewrite ${quoted(root)} --write   # ${rewriteCount} ${config.rewrite.label}`,
      (contentCount || rewriteCount) &&
        `${config.tool} check ${quoted(root)}   # again, to see what's left`,
    ].filter(Boolean);
    const summary = [
      `${findings.length} findings: ${warnings} to act on, ${findings.length - warnings} informational${options.verbose ? "" : " (--verbose lists them)"}.`,
      ...(left.length ? ["", "Not migrated:", ...left.map((line) => `  - ${line}`)] : []),
      ...(next.length ? ["", "Next:", ...next.map((line) => `  ${line}`)] : []),
    ];
    return [...shown.map((finding) => format(toDiagnostic(finding))), summary.join("\n")].join(
      "\n\n",
    );
  }

  return { toDiagnostic, formatFindings };
}
