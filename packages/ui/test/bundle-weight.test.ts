import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";

const packages = fileURLToPath(new URL("../../", import.meta.url));

function distChunkImports(pkg: string, entry: string): string[] {
  const dist = `${packages}${pkg}/dist/`;
  const visited = new Set<string>();
  const walk = (file: string) => {
    if (visited.has(file)) return;
    visited.add(file);
    const code = readFileSync(`${dist}${file}`, "utf8");
    for (const match of code.matchAll(/from["'`]\.\/([^"'`]+\.mjs)["'`]/g)) walk(match[1]!);
  };
  walk(entry);
  return [...visited];
}

describe("built bundle weight", () => {
  it("precompiles component CSS instead of shipping comark-zoom/theme in renderer chunks", () => {
    for (const pkg of ["badge", "tabs", "code", "math", "time"]) {
      const files = distChunkImports(pkg, "vue-renderers.mjs");
      const bundled = files
        .map((file) => readFileSync(`${packages}${pkg}/dist/${file}`, "utf8"))
        .join("\n");
      expect(bundled, pkg).not.toMatch(/["'`]ui-text-highlighted["'`]/);
    }
  });

  it("keeps relativize and describeTime out of comark-time renderer chunks", () => {
    for (const entry of ["vue-renderers.mjs", "react-renderers.mjs"]) {
      const files = distChunkImports("time", entry);
      expect(
        files.some((file) => file.startsWith("describe-")),
        entry,
      ).toBe(false);
      const bundled = files
        .map((file) => readFileSync(`${packages}time/dist/${file}`, "utf8"))
        .join("\n");
      expect(bundled, entry).not.toContain("visibilitychange");
    }
  });

  it("precompiles typesetCss instead of bundling its generator", () => {
    const typesetChunks = readdirSync(`${packages}ui/dist`).filter(
      (file) =>
        (file.startsWith("typeset-css-") || file.startsWith("typeset-rules-")) &&
        file.endsWith(".mjs"),
    );
    expect(typesetChunks.length).toBeGreaterThan(0);
    const code = typesetChunks
      .map((file) => readFileSync(`${packages}ui/dist/${file}`, "utf8"))
      .join("\n");
    expect(code).not.toContain("comark-zoom/theme");
    expect(code).toContain("--comark-wide-width:48em");
    expect(code).not.toContain(".flatMap(");
  });

  it("widens the caveat font declaration instead of embedding the base64 literal", () => {
    expect(statSync(`${packages}annotate/dist/font.d.mts`).size).toBeLessThan(500);
  });
});
