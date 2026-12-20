import { formatDiagnostic, type Diagnostic } from "nostics";
import { ansiFormatter } from "nostics/formatters/ansi";
import { createMigrationReport } from "../../../shared/migration-report.ts";
import type { Finding } from "./check.ts";
import { catalog, diagnostics, type Code } from "./diagnostics.ts";

/**
 * Findings as nostics diagnostics, warnings first, then a summary that says what the migration leaves undone and
 * what to run next. With `json`, one JSON array an agent can read.
 */
export const { toDiagnostic, formatFindings } = createMigrationReport<
  Code,
  Finding,
  Diagnostic<unknown>
>({
  tool: "remark-to-comark",
  catalog,
  diagnostics,
  formatDiagnostic,
  ansiFormatter,
  notMigrated: [
    ["RTC0101", (n) => `${n} framework or component setups are reported, not rewritten (RTC0101).`],
    ["RTC0105", (n) => `${n} of the project's own plugins need porting by hand (RTC0105).`],
    ["RTC0106", (n) => `${n} plugins have no Comark counterpart (RTC0106).`],
    ["RTC0201", (n) => `${n} unified chains can't be rewritten as they are (RTC0201).`],
    ["RTC0301", "MDX is left as it is (RTC0301)."],
    [
      "RTC0303",
      (n) => `${n} Markdown files have blocks left as written; check them by hand (RTC0303).`,
    ],
  ],
  content: {
    code: "RTC0302",
    target: (_findings, root, quoted) =>
      quoted(root === "." ? "**/*.{md,mdx}" : `${root}/**/*.{md,mdx}`),
    note: "Markdown files; MDX stays as it is",
  },
  rewrite: { code: "RTC0202", label: "unified chains" },
});
