import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseSync } from "oxc-parser";
import { describe, expect, it } from "vite-plus/test";

const packages = fileURLToPath(new URL("../../", import.meta.url));
const withRenderers = readdirSync(packages).filter((name) => {
  const { exports } = JSON.parse(readFileSync(`${packages}${name}/package.json`, "utf8"));
  return exports && "./vue/renderers" in exports;
});

/** The names a module declares as values. `export type` and interfaces are left out. */
function valueExports(file: string) {
  const names: string[] = [];
  for (const node of parseSync(file, readFileSync(file, "utf8")).program.body) {
    if (node.type === "ExportDefaultDeclaration") names.push("default");
    if (node.type !== "ExportNamedDeclaration") continue;
    const { declaration } = node;
    if (declaration?.type === "VariableDeclaration")
      for (const { id } of declaration.declarations) names.push(String("name" in id && id.name));
    else if (
      declaration &&
      (declaration.type === "FunctionDeclaration" ||
        declaration.type === "TSDeclareFunction" ||
        declaration.type === "ClassDeclaration" ||
        declaration.type === "TSEnumDeclaration") &&
      declaration.id
    )
      names.push(declaration.id.name);
    for (const one of node.specifiers)
      if (node.exportKind !== "type" && one.exportKind !== "type")
        names.push(String("name" in one.exported ? one.exported.name : one.exported.value));
  }
  return names.toSorted();
}

describe("renderers entries", () => {
  it("has one in every package that re-exports its parse plugin", () => {
    expect(withRenderers.length).toBeGreaterThan(30);
  });

  it.each(["vue", "react"])(
    "declare in %s-renderers.d.mts the values %s-renderers.mjs exports, and no parse plugin",
    async (framework) => {
      const mismatches: Record<string, unknown> = {};
      for (const name of withRenderers) {
        const dist = `${packages}${name}/dist/${framework}-renderers`;
        const runtime = Object.keys(await import(pathToFileURL(`${dist}.mjs`).href)).toSorted();
        const declared = valueExports(`${dist}.d.mts`);
        if (JSON.stringify(runtime) !== JSON.stringify(declared) || runtime.includes("default"))
          mismatches[name] = { runtime, declared };
      }
      expect(mismatches).toEqual({});
    },
    60_000,
  );

  it("declare in svelte/renderers.d.ts the values svelte/renderers.js exports, and no parse plugin", () => {
    const mismatches: Record<string, unknown> = {};
    for (const name of withRenderers) {
      const dist = `${packages}${name}/dist/svelte/renderers`;
      const runtime = valueExports(`${dist}.js`);
      const declared = valueExports(`${dist}.d.ts`);
      if (JSON.stringify(runtime) !== JSON.stringify(declared) || runtime.includes("default"))
        mismatches[name] = { runtime, declared };
    }
    expect(mismatches).toEqual({});
  });
});
