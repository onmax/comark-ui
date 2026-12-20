import { createMigrationDoctor } from "../../../shared/migration-doctor.ts";
import { check, IGNORE } from "./check.ts";
import { catalog } from "./diagnostics.ts";

// Content edits keep remark's output byte for byte, so `--fix` applies them. A rewritten chain imports @comark/html and
// remark-to-comark/setup, which the project may not have installed yet, so only `--unsafe-fix` applies it.
const extension = createMigrationDoctor({
  name: "remark-to-comark",
  catalog,
  ignore: IGNORE,
  check,
  titles: {
    "remark-to-comark/framework": "A framework owns the remark setup",
    "remark-to-comark/plugin": "A remark plugin and what it becomes on Comark",
    "remark-to-comark/custom-plugin": "The project's own remark plugin needs a port",
    "remark-to-comark/unsupported-plugin": "A remark plugin with no Comark counterpart",
    "remark-to-comark/chain": "A unified chain the rewrite can't replace",
    "remark-to-comark/rewritable-chain": "A unified chain the rewrite can replace",
    "remark-to-comark/mdx": "MDX the migration leaves alone",
    "remark-to-comark/content": "Markdown Comark would read differently from remark",
  },
  fixes: {
    RTC0302: {
      kind: "safe",
      message: "Escapes the Markdown Comark would read differently; remark renders it as before.",
    },
    RTC0202: {
      kind: "unsafe",
      message:
        "Replaces the chain with `renderHtml(markdown, comarkOptions(…))`; install @comark/html and remark-to-comark afterwards.",
    },
  },
});

/**
 * A Doctor Extension that reports what moving the project from remark to Comark involves, with the same diagnostics
 * as `remark-to-comark check`. Register it in `doctor.config.ts` next to comark-linter's and run `vite-doctor .`.
 */
export default function remarkToComark() {
  return extension();
}
