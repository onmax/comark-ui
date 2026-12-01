// Every package builds ESM with types and fails on publint, and the ones with components build them the same way.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, type Rolldown, type UserConfig } from "tsdown";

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

export const definePackage = (config: UserConfig) =>
  defineConfig({
    format: ["esm"],
    dts: true,
    clean: true,
    publint: true,
    ...config,
    plugins: [thirdPartyLicenses(), config.plugins],
  });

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
      {
        // For apps that load the styles with their CSS, so server-rendered pages don't shift when the styles arrive.
        name: "style-css",
        generateBundle() {
          this.emitFile({ type: "asset", fileName: "style.css", source: css });
        },
      },
      config.plugins,
    ],
  });
