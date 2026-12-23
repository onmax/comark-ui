import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vite-plus/test";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "comark-annotate-cli-"));
const doc = join(dir, "doc.md");
writeFileSync(doc, "# OK\n");
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function run(...args: string[]) {
  return spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: "utf8" });
}

describe("cli", () => {
  it("names an unknown option and prints usage instead of a stack trace", () => {
    const result = run("check", "--nope");
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("--nope");
    expect(result.stderr).toContain("Usage:");
    expect(result.stderr).not.toContain("at parseArgs");
  });

  it.each([
    ["check with -o", ["check", doc, "-o", "out.html"], "-o"],
    ["check with --sheet", ["check", doc, "--sheet", "sheet.png"], "--sheet"],
    ["render with --sheet", ["render", doc, "--sheet", "sheet.png"], "--sheet"],
  ])("rejects unsupported flags for %s", (_, args, flag) => {
    const result = run(...args);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("comark-annotate:");
    expect(result.stderr).toContain(flag);
  });

  it.each([
    ["missing command", []],
    ["unknown command", ["nope", doc]],
    ["missing files", ["check"]],
  ])("writes usage errors to stderr and keeps stdout empty for %s", (_, args) => {
    const result = run(...args);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("comark-annotate:");
    expect(result.stderr).toContain("Usage:");
  });

  it("prints help to stdout and exits 0", () => {
    const result = run("--help");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Usage:");
    expect(result.stderr).toBe("");
  });
});
