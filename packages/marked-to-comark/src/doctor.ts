import { createMigrationDoctor } from "../../../shared/migration-doctor.ts";
import { check, IGNORE } from "./check.ts";
import { catalog } from "./diagnostics.ts";

// Content edits keep marked's output byte for byte, so `--fix` applies them. A rewritten call imports @comark/html and
// marked-to-comark/setup, which the project may not have installed yet, so only `--unsafe-fix` applies it.
const extension = createMigrationDoctor({
  name: "marked-to-comark",
  catalog,
  ignore: IGNORE,
  check,
  titles: {
    "marked-to-comark/unresolved": "A marked setup the scan can't read",
    "marked-to-comark/extension": "A marked option or extension and what it becomes on Comark",
    "marked-to-comark/custom-code": "The project's own marked code needs a port",
    "marked-to-comark/unsupported": "A marked option or extension with no Comark counterpart",
    "marked-to-comark/call": "A marked call the rewrite can't replace",
    "marked-to-comark/rewritable-call": "A marked call the rewrite can replace",
    "marked-to-comark/content": "Markdown Comark would read differently from marked",
  },
  fixes: {
    MKC0302: {
      kind: "safe",
      message: "Escapes the Markdown Comark would read differently; marked renders it as before.",
    },
    MKC0202: {
      kind: "unsafe",
      message:
        "Replaces the call with `await renderHtml(markdown, comarkOptions(…))`; install comark, @comark/html, and marked-to-comark afterwards.",
    },
  },
});

/**
 * A Doctor Extension that reports what moving the project from marked to Comark involves, with the same diagnostics
 * as `marked-to-comark check`. Register it in `doctor.config.ts` next to comark-linter's and run `vite-doctor .`.
 */
export default function markedToComark() {
  return extension();
}
