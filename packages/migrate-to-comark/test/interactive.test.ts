import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { detect } from "readerly/detect";
import { shouldPrompt } from "../src/interactive.ts";

const none = { yes: false, dryRun: false, json: false };
const reader = (
  env: Record<string, string>,
  streams: { stdin?: boolean; stdout?: boolean; stderr?: boolean } = {},
) =>
  detect({
    env,
    stdin: { isTTY: streams.stdin ?? true },
    stdout: { isTTY: streams.stdout ?? true },
    stderr: { isTTY: streams.stderr ?? true },
  });

describe("shouldPrompt", () => {
  it("asks a person at a terminal", () => {
    expect(shouldPrompt(none, reader({}))).toBe(true);
  });

  it.each([
    ["--yes", { ...none, yes: true }],
    ["--dry-run", { ...none, dryRun: true }],
    ["--json", { ...none, json: true }],
  ])("never asks with %s", (_flag, flags) => {
    expect(shouldPrompt(flags, reader({}))).toBe(false);
  });

  it("never asks a coding agent, even with a TTY on every stream", () => {
    expect(shouldPrompt(none, reader({ AI_AGENT: "claude-code" }))).toBe(false);
  });

  it("never asks in CI, even with a TTY", () => {
    expect(shouldPrompt(none, reader({ GITHUB_ACTIONS: "true" }))).toBe(false);
  });

  it.each([
    ["stdout", { stdout: false }],
    ["stderr", { stderr: false }],
    ["stdin", { stdin: false }],
  ])("never asks when %s is redirected", (_name, streams) => {
    expect(shouldPrompt(none, reader({}, streams))).toBe(false);
  });
});

// The case that used to hang: stdin and stdout are a terminal, but an agent is reading.
describe.skipIf(spawnSync("script", ["--version"]).status !== 0)(
  "migrate-to-comark on a terminal",
  () => {
    const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
    const root = mkdtempSync(join(tmpdir(), "migrate-interactive-"));
    afterAll(() => rmSync(root, { recursive: true, force: true }));
    writeFileSync(join(root, ".git"), "fixture");
    writeFileSync(
      join(root, "package.json"),
      JSON.stringify({ dependencies: { remark: "^15.0.0" } }),
    );
    const clean = Object.fromEntries(
      Object.entries(process.env).filter(
        ([name]) =>
          !/^(AI_AGENT|AGENT|CI|GITHUB_ACTIONS|CLAUDE|CODEX|CURSOR|T3CODE|GEMINI|OPENCODE)/.test(
            name,
          ),
      ),
    );
    const wizard = (env: Record<string, string>) =>
      spawnSync("script", ["-qec", 'exec "$NODE_BIN" "$CLI_FILE" "$TEST_ROOT"', "/dev/null"], {
        encoding: "utf8",
        input: "",
        timeout: 20_000,
        env: {
          ...clean,
          TERM: "xterm-256color",
          NODE_BIN: process.execPath,
          CLI_FILE: cli,
          TEST_ROOT: root,
          ...env,
        },
      });

    it("reports and exits for an agent instead of opening the wizard", () => {
      const run = wizard({ AI_AGENT: "claude-code" });
      expect(run.status).toBe(0);
      expect(run.stdout).not.toContain("┌");
    });

    it("opens the wizard for a person", () => {
      const run = wizard({});
      expect(run.stdout).toContain("migrate-to-comark");
      expect(run.stdout).toContain("┌");
    });
  },
);
