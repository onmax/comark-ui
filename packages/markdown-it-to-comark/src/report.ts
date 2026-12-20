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
  tool: "markdown-it-to-comark",
  catalog,
  diagnostics,
  formatDiagnostic,
  ansiFormatter,
  notMigrated: [
    [
      "MIC0101",
      (n) => `${n} framework or caller-owned setups are reported, not rewritten (MIC0101).`,
    ],
    ["MIC0105", (n) => `${n} plugins or hand-made changes need checking on Comark (MIC0105).`],
    ["MIC0106", (n) => `${n} plugins have no Comark counterpart (MIC0106).`],
    ["MIC0107", (n) => `${n} options don't carry over as written (MIC0107).`],
    ["MIC0201", (n) => `${n} markdown-it setups can't be rewritten as they are (MIC0201).`],
    [
      "MIC0303",
      (n) => `${n} Markdown files have blocks left as written; check them by hand (MIC0303).`,
    ],
  ],
  content: {
    code: "MIC0302",
    target: (_findings, root, quoted) => quoted(root === "." ? "**/*.md" : `${root}/**/*.md`),
    note: "Markdown files",
  },
  rewrite: { code: "MIC0202", label: "markdown-it setups" },
});
