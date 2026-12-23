import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vite-plus/test";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "comark-lint-cli-"));
const doc = join(dir, "doc.md");
writeFileSync(doc, "# OK\n");
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function run(...args: string[]) {
  return spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: "utf8" });
}

describe("cli", () => {
  it("prints help to stdout and exits 0", () => {
    const result = run("--help");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Usage: comark-lint");
    expect(result.stderr).toBe("");
  });

  it("returns valid JSON on stdout for --format json", () => {
    const result = run("--format", "json", doc);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual([]);
    expect(result.stderr).toBe("");
  });

  it.each([
    ["unknown option", ["--format", "json", "--nope"], "--nope"],
    ["missing file arguments", ["--format", "json"], "file or glob"],
    ["invalid format", ["--format", "yaml", doc], "yaml"],
  ])("writes usage errors to stderr and keeps stdout empty for %s", (_, args, expected) => {
    const result = run(...args);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain(expected);
    expect(result.stderr).toContain("Usage: comark-lint");
  });
});
