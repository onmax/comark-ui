import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

function run(...args: string[]) {
  return spawnSync(process.execPath, [cli, ...args], { cwd: tmpdir(), encoding: "utf8" });
}

describe("cli", () => {
  it("names an unknown option and prints usage instead of a stack trace", () => {
    const result = run("--nope");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("--nope");
    expect(result.stderr).toContain("Usage:");
    expect(result.stderr).not.toContain("at parseArgs");
  });

  it("rejects an empty --only value", () => {
    const result = run("--only", "");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("--only takes remark, markdown-it, marked");
  });

  it("writes extra-argument usage errors to stderr without polluting --json stdout", () => {
    const result = run("a", "b", "--json");
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("Usage:");

    const help = run("--help");
    expect(help.status).toBe(0);
    expect(help.stdout).toContain("Usage:");
    expect(help.stderr).toBe("");
  });
});
