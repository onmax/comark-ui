import { createMigrationDoctor } from "../../../shared/migration-doctor.ts";
import { check, IGNORE } from "./check.ts";
import { catalog } from "./diagnostics.ts";

// Content edits keep markdown-it's output byte for byte, so `--fix` applies them. A rewritten setup imports
// @comark/html and markdown-it-to-comark, which the project may not have installed yet, so only `--unsafe-fix` applies it.
const extension = createMigrationDoctor({
  name: "markdown-it-to-comark",
  catalog,
  ignore: IGNORE,
  check,
  titles: {
    "markdown-it-to-comark/framework": "A framework owns the markdown-it setup",
    "markdown-it-to-comark/plugin": "A markdown-it plugin and what it becomes on Comark",
    "markdown-it-to-comark/custom-plugin":
      "A plugin or change to markdown-it that needs checking on Comark",
    "markdown-it-to-comark/unsupported-plugin": "A markdown-it plugin with no Comark counterpart",
    "markdown-it-to-comark/option": "A markdown-it option that doesn't carry over as written",
    "markdown-it-to-comark/setup": "A markdown-it setup the rewrite can't replace",
    "markdown-it-to-comark/rewritable-setup": "A markdown-it setup the rewrite can replace",
    "markdown-it-to-comark/content": "Markdown Comark would read differently from markdown-it",
  },
  fixes: {
    MIC0302: {
      kind: "safe",
      message:
        "Escapes the Markdown Comark would read differently; markdown-it renders it as before.",
    },
    MIC0202: {
      kind: "unsafe",
      message:
        "Replaces the setup with `await renderHtml(markdown, comarkOptions(…))`; install @comark/html, comark, and markdown-it-to-comark afterwards.",
    },
  },
});

/**
 * A Doctor Extension that reports what moving the project from markdown-it to Comark involves, with the same
 * diagnostics as `markdown-it-to-comark check`. Register it in `doctor.config.ts` next to comark-linter's and run
 * `vite-doctor .`.
 */
export default function markdownItToComark() {
  return extension();
}
