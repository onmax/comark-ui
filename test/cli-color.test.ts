import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";

// Runs each migrator's `check` on a real pseudo-terminal, so `process.stdout.isTTY` is true, as it is for a person.
const hasScript = spawnSync("script", ["--version"]).status === 0;
const ANSI = /\u001B\[/;
const migrators = [
  ["remark-to-comark", `import { remark } from "remark";\nremark().use(plugin);\n`],
  [
    "markdown-it-to-comark",
    `import MarkdownIt from "markdown-it";\nnew MarkdownIt().use(plugin);\n`,
  ],
  ["marked-to-comark", `import { marked } from "marked";\nmarked.use(plugin);\n`],
] as const;

// Variables that decide the reader, cleared so the test host's own agent or CI markers never leak in.
const readerVars =
  /^(AI_AGENT|AGENT|CI|GITHUB_ACTIONS|NO_COLOR|FORCE_COLOR|CLAUDE|CODEX|CURSOR|T3CODE|GEMINI|OPENCODE)/;

function terminal(tool: string, root: string, env: Record<string, string>) {
  const cli = fileURLToPath(new URL(`../packages/${tool}/src/cli.ts`, import.meta.url));
  const clean = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !readerVars.test(name)),
  );
  const result = spawnSync(
    "script",
    ["-qec", `${process.execPath} ${cli} check ${root}`, "/dev/null"],
    { encoding: "utf8", env: { ...clean, TERM: "xterm-256color", ...env } },
  );
  return result.stdout;
}

describe.skipIf(!hasScript).each(migrators)("%s check on a terminal", (tool, source) => {
  const root = mkdtempSync(join(tmpdir(), "cli-color-"));
  mkdirSync(join(root, "src"));
  writeFileSync(join(root, "package.json"), "{}");
  writeFileSync(join(root, "src/render.ts"), source);
  execFileSync("git", ["init", "-q"], { cwd: root });

  it("colors for a person at a terminal", () => {
    expect(terminal(tool, root, {})).toMatch(ANSI);
  });

  it("stays plain under NO_COLOR", () => {
    expect(terminal(tool, root, { NO_COLOR: "1" })).not.toMatch(ANSI);
  });

  it("stays plain for a coding agent, even on a terminal", () => {
    expect(terminal(tool, root, { AI_AGENT: "claude-code" })).not.toMatch(ANSI);
    expect(terminal(tool, root, { AI_AGENT: "claude-code", FORCE_COLOR: "1" })).not.toMatch(ANSI);
  });
});
