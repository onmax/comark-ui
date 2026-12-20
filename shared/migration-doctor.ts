import { relative } from "node:path";
import type { RuleContext, RuleMeta } from "vite-doctor/extension";
import {
  createRule,
  defineDoctorDiagnostics,
  defineDoctorExtension,
  defineRulePack,
} from "vite-doctor/extension";

interface DoctorFinding<Code extends string> {
  code: Code;
  params: Record<string, unknown> & { at: string };
  file: string;
  line: number;
  edit?: { start: number; end: number; text: string };
}

export interface MigrationDoctorConfig<Code extends string> {
  name: string;
  catalog: Readonly<
    Record<
      Code,
      {
        readonly ruleId: string;
        readonly severity: "warn" | "info";
        readonly why: (params: never) => string;
        readonly fix: (params: never) => string;
      }
    >
  >;
  titles: Readonly<Record<string, string>>;
  fixes: Partial<Record<Code, { kind: "safe" | "unsafe"; message: string }>>;
  ignore: readonly string[];
  check: (
    root: string,
    reader: {
      glob: (pattern: string) => string[] | Promise<string[]>;
      read: (file: string) => string | undefined;
    },
  ) => Promise<DoctorFinding<Code>[]>;
}

/**
 * Shared Vite Doctor extension wiring for the migration packages: caches one project check per run across all rules
 * and maps each finding to its diagnostic, line range, and safe or unsafe fix.
 */
export function createMigrationDoctor<Code extends string>(config: MigrationDoctorConfig<Code>) {
  const docs = `https://comark-ui.onmax.me/${config.name}/diagnostics`;
  // SAFETY: the keys of the catalog are exactly its codes.
  const codes = Object.keys(config.catalog) as Code[];
  const rules = [...new Set(codes.map((code) => config.catalog[code].ruleId))];
  const titles = new Map(Object.entries(config.titles));

  const diagnostics = defineDoctorDiagnostics(
    codes.map((code): { code: string; ruleId: string } => ({
      code,
      ruleId: config.catalog[code].ruleId,
    })),
    { docsBase: (code) => `${docs}#${code.toLowerCase()}` },
  );

  return function extension() {
    // Every Rule reads one check of the project; the first one to run makes it.
    const checkProject = (ctx: RuleContext) => {
      const key = `${config.name}:${ctx.project.root}`;
      let findings = ctx.cache.get<Promise<DoctorFinding<Code>[]>>(key);
      if (!findings) {
        const root = ctx.project.root;
        findings = config.check(root, {
          glob: (pattern) =>
            ctx.fs.glob(pattern, { exclude: config.ignore }).map((file) => relative(root, file)),
          read: (file) => ctx.fs.readText(`${root}/${file}`),
        });
        ctx.cache.set(key, findings);
      }
      return findings;
    };

    const doctorRules = rules.map((id) => {
      const own = codes.filter((code) => config.catalog[code].ruleId === id);
      const warns = own.some((code) => config.catalog[code].severity === "warn");
      const fixable: RuleMeta["fixable"] =
        own.map((code) => config.fixes[code]?.kind).find(Boolean) ?? false;
      return createRule({
        meta: {
          id,
          title: titles.get(id) ?? id,
          category: "migration",
          severity: warns ? "warn" : "info",
          fixable,
          execution: "manifest",
          cacheScope: "none",
        },
        create(ctx) {
          return {
            async onProjectEnd() {
              for (const finding of await checkProject(ctx)) {
                const entry = config.catalog[finding.code];
                if (entry.ruleId !== id) continue;
                // SAFETY: check() gives each finding the params its code's why and fix read.
                const params = finding.params as never;
                const fix = config.fixes[finding.code];
                ctx.report(
                  diagnostics.diagnostics[finding.code]({
                    why: entry.why(params),
                    fix: entry.fix(params),
                    sources: [`${finding.file}:${finding.line}`],
                  }),
                  {
                    file: `${ctx.project.root}/${finding.file}`,
                    range: lineRange(
                      ctx.fs.readText(`${ctx.project.root}/${finding.file}`) ?? "",
                      finding.line,
                    ),
                    ...(fix &&
                      finding.edit && {
                        fix: {
                          kind: fix.kind,
                          message: fix.message,
                          edits: [
                            {
                              range: { start: finding.edit.start, end: finding.edit.end },
                              text: finding.edit.text,
                            },
                          ],
                        },
                      }),
                  },
                );
              }
            },
          };
        },
      });
    });

    return defineDoctorExtension({
      name: config.name,
      rulePacks: [
        defineRulePack({
          name: config.name,
          version: "0.0.0",
          rules: doctorRules,
          diagnostics,
          presets: { recommended: rules },
        }),
      ],
    });
  };
}

/** The offsets of a 1-based line, so editors and agents that read offsets land on the finding. */
function lineRange(source: string, line: number) {
  let start = 0;
  for (let current = 1; current < line && start !== -1; current++)
    start = source.indexOf("\n", start) + 1 || -1;
  if (start === -1) start = 0;
  const end = source.indexOf("\n", start);
  return { start, end: end === -1 ? source.length : end, line, column: 1 };
}
