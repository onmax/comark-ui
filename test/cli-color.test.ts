import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vite-plus/test";

// Runs each migrator's `check` on a real pseudo-terminal, so `process.stdout.isTTY` is true, as it is for a person.
const hasScript = spawnSync("script", ["--version"]).status === 0;
const ANSI = "\u001B[";
const migrators = [
  ["remark-to-comark", `import { remark } from "remark";\nremark().use(plugin);\n`],
  [
    "markdown-it-to-comark",
    `import MarkdownIt from "markdown-it";\nnew MarkdownIt().use(plugin);\n`,
  ],
  ["marked-to-comark", `import { marked } from "marked";\nmarked.use(plugin);\n`],
] as const;

function cliPath(tool: string) {
  return fileURLToPath(new URL(`../packages/${tool}/src/cli.ts`, import.meta.url));
}

function terminal(tool: string, root: string, env: Record<string, string>) {
  const result = spawnSync(
    "script",
    ["-qec", 'exec "$NODE_BIN" "$CLI_FILE" check "$TEST_ROOT"', "/dev/null"],
    {
      encoding: "utf8",
      env: {
        TERM: "xterm-256color",
        NODE_BIN: process.execPath,
        CLI_FILE: cliPath(tool),
        TEST_ROOT: root,
        ...env,
      },
    },
  );
  expect(result.stdout).toContain("render.ts");
  return result.stdout;
}

it.each(migrators)("%s prints help without running a command", (tool) => {
  for (const args of [[], ["--help"], ["-h"], ["help"], ["check", "--help"]]) {
    const result = spawnSync(process.execPath, [cliPath(tool), ...args], { encoding: "utf8" });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`${tool} check [dir]`);
    expect(result.stderr).toBe("");
  }
});

it.each(migrators)("%s rejects unsupported --format through its argument parser", (tool) => {
  const result = spawnSync(process.execPath, [cliPath(tool), "--format", "invalid"], {
    encoding: "utf8",
    env: {},
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/unknown option ['"]--format['"]/i);
  expect(result.stderr).toContain("Usage:");
  expect(result.stderr).not.toContain("ERR_PARSE_ARGS");
  expect(result.stderr).not.toContain("FailureError");
});

describe.skipIf(!hasScript).each(migrators)("%s check on a terminal", (tool, source) => {
  const root = mkdtempSync(join(tmpdir(), "cli-color-"));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "src"));
  writeFileSync(join(root, "package.json"), "{}");
  writeFileSync(join(root, "src/render.ts"), source);
  writeFileSync(join(root, ".git"), "fixture");

  it("colors for a person at a terminal", () => {
    expect(terminal(tool, root, {})).toContain(ANSI);
  });

  it("stays plain under NO_COLOR", () => {
    expect(terminal(tool, root, { NO_COLOR: "1" })).not.toContain(ANSI);
  });

  it("stays plain for a coding agent, even on a terminal", () => {
    expect(terminal(tool, root, { AI_AGENT: "claude-code" })).not.toContain(ANSI);
    expect(terminal(tool, root, { AI_AGENT: "claude-code", FORCE_COLOR: "1" })).not.toContain(ANSI);
  });
});
