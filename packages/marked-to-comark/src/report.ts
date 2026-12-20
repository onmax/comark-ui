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
  tool: "marked-to-comark",
  catalog,
  diagnostics,
  formatDiagnostic,
  ansiFormatter,
  notMigrated: [
    ["MKC0101", (n) => `${n} marked setups can't be read (MKC0101).`],
    [
      "MKC0105",
      (n) => `${n} pieces of the project's own marked code need porting by hand (MKC0105).`,
    ],
    ["MKC0106", (n) => `${n} options or extensions have no Comark counterpart (MKC0106).`],
    ["MKC0201", (n) => `${n} marked calls can't be rewritten as they are (MKC0201).`],
    [
      "MKC0303",
      (n) => `${n} Markdown files have blocks left as written; check them by hand (MKC0303).`,
    ],
    ["MKC0304", "Markdown no marked code reads was left alone (MKC0304)."],
  ],
  content: {
    code: "MKC0302",
    target: (findings, _root, quoted) =>
      [
        ...new Set(
          findings.flatMap((f) =>
            f.code === "MKC0302"
              ? [
                  f.file.includes("/")
                    ? `${f.file.slice(0, f.file.lastIndexOf("/"))}/**/*.md`
                    : f.file,
                ]
              : [],
          ),
        ),
      ]
        .map(quoted)
        .join(" "),
    note: "Markdown files; content changes only what Comark would read differently",
  },
  rewrite: { code: "MKC0202", label: "marked calls" },
});
