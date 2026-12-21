import type { RuleContext } from "vite-doctor/extension";
import {
  createRule,
  defineDoctorDiagnostics,
  defineDoctorExtension,
  defineRulePack,
} from "vite-doctor/extension";
import {
  lintFiles,
  resolveConfig,
  type Config,
  type Diagnostic,
  type LintedFile,
  type Rule,
} from "./index.ts";
import { catalog, type RuleInfo } from "./rules/index.ts";

type IndexedFinding = {
  file: string;
  start: number;
  diagnostic: Diagnostic;
};

const lineStarts = (text: string): number[] => {
  const starts = [0];
  for (let at = 0; at < text.length; at++) {
    const code = text.charCodeAt(at);
    if (code === 10) starts.push(at + 1);
    else if (code === 13) {
      if (text.charCodeAt(at + 1) === 10) at++;
      starts.push(at + 1);
    }
  }
  return starts;
};

export type DoctorOptions = Config & {
  /** Markdown to check, relative to the project root. Default `**\/*.{md,mdc}`. */
  include?: string;
  /** Globs to skip. Default `node_modules` and `dist`. */
  exclude?: readonly string[];
};

// SAFETY: built from every entry of the catalog, whose keys are exactly the rules.
const ids = Object.keys(catalog) as Rule[];
const info: Record<Rule, RuleInfo> = catalog;
const ruleOf = new Map<string, Rule>(ids.map((id) => [info[id].code, id]));

const diagnostics = defineDoctorDiagnostics(
  ids.map((ruleId) => ({ code: info[ruleId].code, ruleId })),
  {
    docsBase: (code) => {
      const rule = ruleOf.get(code);
      return rule && `https://comark-ui.onmax.me/doctor/${rule.replace(/^comark\//, "")}`;
    },
  },
);

/**
 * A Doctor Extension that lints the project's Markdown with lint-comark. Register it in
 * `doctor.config.ts` and run `vite-doctor . --config doctor.config.ts`.
 */
export default function comark(options: DoctorOptions = {}) {
  const {
    include = "**/*.{md,mdc}",
    exclude = ["**/node_modules/**", "**/dist/**"],
    ...config
  } = options;

  // Every Rule reads the same results; the first one to run lints the files. Rules may only read through `ctx.fs`,
  // so links are checked through it too. The URL cache is written with node:fs, since `ctx.fs` can't write.
  const lintProject = (ctx: RuleContext) => {
    const key = `lint-comark:${ctx.project.root}`;
    let results = ctx.cache.get<Promise<LintedFile[]>>(key);
    if (!results) {
      results = resolveConfig(config).then((resolved) =>
        lintFiles(ctx.fs.glob(include, { exclude }), {
          ...resolved,
          root: ctx.project.root,
          read: (path) => ctx.fs.readText(path),
          exists: (path) => ctx.fs.exists(path),
          list: (path) => ctx.fs.readDir(path)?.map((entry) => entry.name),
        }),
      );
      ctx.cache.set(key, results);
    }
    return results;
  };

  const findingsByRule = (ctx: RuleContext) => {
    const key = `lint-comark:by-rule:${ctx.project.root}`;
    let indexed = ctx.cache.get<Promise<Map<Rule, IndexedFinding[]>>>(key);
    if (!indexed) {
      indexed = lintProject(ctx).then((files) => {
        const byRule = new Map<Rule, IndexedFinding[]>();
        for (const { file, text = "", diagnostics: found } of files) {
          if (!found.length) continue;
          const starts = lineStarts(text);
          for (const diagnostic of found) {
            const start = (starts[diagnostic.line - 1] ?? 0) + (diagnostic.column ?? 1) - 1;
            let list = byRule.get(diagnostic.rule);
            if (!list) byRule.set(diagnostic.rule, (list = []));
            list.push({ file, start, diagnostic });
          }
        }
        return byRule;
      });
      ctx.cache.set(key, indexed);
    }
    return indexed;
  };

  const doctorRules = ids.map((id) =>
    createRule({
      meta: {
        id,
        title: info[id].title,
        category: "content",
        severity: info[id].severity ?? "warn",
        execution: "manifest",
        // The result depends on the comark plugins installed, which the Rule imports instead of reading.
        cacheScope: "none",
        ...(id === "comark/dead-url" && { determinism: "env-dependent" as const }),
      },
      create(ctx) {
        return {
          async onProjectEnd() {
            const items = (await findingsByRule(ctx)).get(id);
            if (!items) return;
            for (const { file, start, diagnostic } of items) {
              ctx.report(
                diagnostics.diagnostics[info[id].code]({
                  why: diagnostic.message,
                  fix: diagnostic.fix,
                  sources: [`${file}:${diagnostic.line}:${diagnostic.column ?? 1}`],
                  cause: diagnostic.cause,
                }),
                {
                  file,
                  range: {
                    start,
                    end: start,
                    line: diagnostic.line,
                    column: diagnostic.column ?? 1,
                  },
                },
              );
            }
          },
        };
      },
    }),
  );

  return defineDoctorExtension({
    name: "comark",
    rulePacks: [
      defineRulePack({
        name: "comark",
        version: "1.0.0",
        rules: doctorRules,
        diagnostics,
        presets: { recommended: ids },
      }),
    ],
  });
}
