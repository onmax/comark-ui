// Every package builds ESM with types and fails on publint, and the ones with components build them the same way.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseSync, type ExportNamedDeclaration } from "oxc-parser";
import { defineConfig, type Rolldown, type UserConfig } from "tsdown";
import { styleMarker } from "./shared/styles.ts";

/** Lists every npm package whose code ended up in the bundle, with its licence text, since bundling drops its LICENSE. */
const thirdPartyLicenses = (): Rolldown.Plugin => ({
  name: "third-party-licenses",
  generateBundle(_, bundle) {
    const roots = new Set<string>();
    for (const chunk of Object.values(bundle)) {
      if (chunk.type !== "chunk") continue;
      for (const [id, { renderedLength }] of Object.entries(chunk.modules)) {
        // Workspace packages resolve to their real path outside node_modules, so they never match.
        const at = id.lastIndexOf("/node_modules/");
        if (at === -1 || renderedLength === 0) continue;
        const start = at + "/node_modules/".length;
        const parts = id.slice(start).split("/");
        const name = parts[0]!.startsWith("@") ? `${parts[0]}/${parts[1]}` : parts[0]!;
        roots.add(id.slice(0, start + name.length));
      }
    }
    const entries = new Map<string, string>();
    for (const root of roots) {
      const { name, version, license } = JSON.parse(
        readFileSync(join(root, "package.json"), "utf8"),
      );
      const file = readdirSync(root).find((f) => /^(licen[cs]e|copying)/i.test(f));
      if (!file) this.error(`${name}@${version} is bundled but ships no LICENSE file to copy.`);
      const id = typeof license === "string" ? license : (license?.type ?? "see text");
      const text = readFileSync(join(root, file), "utf8").trim();
      entries.set(
        `${name}@${version}`,
        `## ${name} ${version}\n\nLicense: ${id}\n\n\`\`\`text\n${text}\n\`\`\`\n`,
      );
    }
    if (entries.size === 0) return;
    const sections = [...entries].toSorted(([a], [b]) => a.localeCompare(b)).map(([, s]) => s);
    this.emitFile({
      type: "asset",
      fileName: "THIRD-PARTY-LICENSES.md",
      source: `# Third-party licenses\n\nThis package bundles code from these packages.\n\n${sections.join("\n")}`,
    });
  },
});

const RENDERERS = "?renderers";

const nameOf = (node: { name?: string; value?: unknown }) => String(node.name ?? node.value);

/**
 * Splits a renderer entry into its components and the statements that re-export from the parse plugin's module.
 * `plugin` is empty unless one of them exports a value, not only types, and `values` names those.
 */
const splitPlugin = (file: string, source: string, root = "./index.ts") => {
  const reexports = parseSync(file, source).program.body.filter(
    (node): node is ExportNamedDeclaration =>
      node.type === "ExportNamedDeclaration" && node.source?.value === root,
  );
  let renderers = source;
  for (const { start, end } of reexports.toReversed())
    renderers = renderers.slice(0, start) + renderers.slice(end);
  const values = reexports
    .filter((node) => node.exportKind !== "type")
    .flatMap((node) =>
      node.specifiers.filter((one) => one.exportKind !== "type").map((one) => nameOf(one.exported)),
    );
  return {
    renderers,
    values,
    plugin: values.length
      ? reexports.map(({ start, end }) => source.slice(start, end)).join("\n")
      : "",
  };
};

/** Declarations without the export of the values `drop` picks, as `export { a, type B }` keeps only `type B`. */
const withoutValues = (
  file: string,
  source: string,
  drop: (name: string) => boolean,
  from?: string,
) => {
  const statements = parseSync(file, source).program.body.filter(
    (node): node is ExportNamedDeclaration =>
      node.type === "ExportNamedDeclaration" &&
      node.exportKind !== "type" &&
      !node.declaration &&
      node.source?.value === from,
  );
  let result = source;
  for (const node of statements.toReversed()) {
    const kept = node.specifiers.filter(
      (one) => one.exportKind === "type" || !drop(nameOf(one.exported)),
    );
    const list = kept.map(({ start, end }) => source.slice(start, end)).join(", ");
    const tail = node.source ? ` from ${source.slice(node.source.start, node.source.end)}` : "";
    result =
      result.slice(0, node.start) +
      (kept.length ? `export { ${list} }${tail};` : "") +
      result.slice(node.end);
  }
  return result;
};

/**
 * Gives each renderer entry a twin without the parse plugin: `vue-renderers` and `react-renderers`, and `svelte/renderers`
 * in the Svelte package's `dist`. The lazy entries of comark-ui import the twins. A bundler keeps every export of a
 * dynamic import, and the chunk of the parse plugin with it, so an app that parses documents somewhere would
 * download the plugin along with the first block it draws.
 */
export const rendererTwins = (): Rolldown.Plugin => {
  const entries = new Map<string, { name: string; values: string[] }>();
  for (const name of ["vue", "react"]) {
    const file = resolve(`src/${name}.ts`);
    if (!existsSync(file)) continue;
    const { plugin, values } = splitPlugin(file, readFileSync(file, "utf8"));
    if (plugin) entries.set(file, { name, values });
  }
  return {
    name: "renderer-twins",
    buildStart() {
      for (const [file, { name }] of entries)
        this.emitFile({ type: "chunk", id: file + RENDERERS, name: `${name}-renderers` });
    },
    resolveId(id, importer) {
      if (id.endsWith(RENDERERS)) return importer ? resolve(dirname(importer), id) : id;
    },
    // The entry becomes its twin plus the plugin's re-exports, so the components are in the bundle once.
    load(id) {
      const file = id.endsWith(RENDERERS) ? id.slice(0, -RENDERERS.length) : id;
      if (!entries.has(file)) return;
      const { renderers, plugin } = splitPlugin(file, readFileSync(file, "utf8"));
      if (id !== file) return { code: renderers, moduleType: "ts" };
      return {
        code: `export * from "./${file.split("/").pop()}${RENDERERS}";\n${plugin}\n`,
        moduleType: "ts",
      };
    },
    // After the declarations plugin, which writes `vue.d.mts` and `react.d.mts` in its own `generateBundle`.
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        for (const { name, values } of entries.values()) {
          const dts = bundle[`${name}.d.mts`];
          if (!dts) throw new Error(`renderer-twins: ${name}.d.mts is not built yet`);
          const declarations = dts.type === "chunk" ? dts.code : String(dts.source);
          this.emitFile({
            type: "asset",
            fileName: `${name}-renderers.d.mts`,
            source: withoutValues(`${name}.d.mts`, declarations, (one) => values.includes(one)),
          });
        }
        const svelte = resolve("src/svelte/index.js");
        if (!existsSync(svelte)) return;
        const { name } = JSON.parse(readFileSync("package.json", "utf8"));
        const { renderers, plugin } = splitPlugin(svelte, readFileSync(svelte, "utf8"), name);
        if (!plugin) return;
        this.emitFile({ type: "asset", fileName: "svelte/renderers.js", source: renderers });
        const types = resolve("src/svelte/index.d.ts");
        this.emitFile({
          type: "asset",
          fileName: "svelte/renderers.d.ts",
          source: withoutValues(types, readFileSync(types, "utf8"), () => true, name),
        });
      },
    },
  };
};

export const definePackage = (config: UserConfig) =>
  defineConfig({
    format: ["esm"],
    dts: true,
    clean: true,
    publint: true,
    // The HTML renderers write a block's browser script with `toString()`, so minifying the build shortens the page too.
    minify: true,
    ...config,
    plugins: [thirdPartyLicenses(), config.plugins],
  });

const manifest: { name: string } = JSON.parse(readFileSync("package.json", "utf8"));

/**
 * Replaces a static CSS module with its build-time CSS string when it exports only `exportName` (and optional
 * `stylesheet` for `css`), so bundles don't ship `comark-zoom/theme` to compute static CSS at runtime.
 */
export const precompiledStyles = (
  css: string,
  file = "src/styles.ts",
  exportName = "css",
): Rolldown.Plugin => {
  const stylesFile = resolve(file);
  return {
    name: "precompiled-styles",
    load(id) {
      if (id !== stylesFile || !existsSync(stylesFile)) return;
      const source = readFileSync(stylesFile, "utf8");
      const names: string[] = [];
      for (const node of parseSync(stylesFile, source).program.body) {
        if (node.type === "ExportDefaultDeclaration" || node.type === "ExportAllDeclaration")
          return;
        if (node.type !== "ExportNamedDeclaration") continue;
        if (node.exportKind === "type") return;
        if (node.declaration) {
          if (node.declaration.type !== "VariableDeclaration") return;
          for (const d of node.declaration.declarations) {
            if (d.id.type !== "Identifier") return;
            names.push(d.id.name);
          }
        } else {
          for (const s of node.specifiers) {
            if (s.exportKind === "type") return;
            names.push(nameOf(s.exported));
          }
        }
      }
      if (
        !names.length ||
        !names.every((n) => n === exportName || (exportName === "css" && n === "stylesheet"))
      )
        return;
      const extra =
        exportName === "css" && names.includes("stylesheet")
          ? "\nexport const stylesheet: string = css;"
          : "";
      return {
        code: `export const ${exportName}: string = ${JSON.stringify(css)};${extra}\n`,
        moduleType: "ts",
      };
    },
  };
};

/** A package with a renderer per framework: `html`, `client`, `vue`, `react`, and `svelte`, plus `style.css`. `config` adds to these options. */
export const defineComponentsPackage = (
  css: string,
  entry: string[] = [],
  config: UserConfig = {},
) =>
  definePackage({
    ...config,
    entry: ["src/index.ts", "src/html.ts", "src/client.ts", "src/vue.ts", "src/react.ts", ...entry],
    // Svelte components ship as source; the app's Svelte compiler builds them.
    copy: [{ from: "src/svelte", to: "dist" }],
    plugins: [
      precompiledStyles(css),
      rendererTwins(),
      {
        // For apps that load the styles with their CSS, so server-rendered pages don't shift when the styles arrive. The
        // marker tells the components the page has them, which the bundler's `link` doesn't.
        name: "style-css",
        generateBundle() {
          this.emitFile({
            type: "asset",
            fileName: "style.css",
            source: css + styleMarker(manifest.name.replace(/^comark-/, "")),
          });
        },
      },
      config.plugins,
    ],
  });
