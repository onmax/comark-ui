import { fileURLToPath } from "node:url";
import { build, type Rolldown } from "vite";
import { describe, expect, it } from "vite-plus/test";
import html, { type PresetOptions } from "../src/html.ts";
import { names, plugins } from "../src/html-plugins.ts";

const cases: [string, PresetOptions | undefined][] = [
  ["no options", undefined],
  ["blocks turned off", { github: false, links: false, quiz: false, tabs: false, typeset: false }],
  ["callout blocks turned off", { github: { callouts: { blocks: false } }, include: true }],
];

describe("comark-ui/html/plugins", () => {
  it.each(cases)("has the plugins and names of comark-ui/html with %s", (_, options) => {
    const preset = html(options);
    expect(plugins(options).map(({ name }) => name)).toEqual(
      preset.plugins.map(({ name }) => name),
    );
    expect(names(options)).toEqual([...Object.keys(preset.components), ...preset.blocks]);
  });

  it("loads no renderers, block styles, or editor metadata", async () => {
    const ids = await modules(fileURLToPath(new URL("../src/html-plugins.ts", import.meta.url)));
    expect(ids.some((id) => /\/packages\/quiz\//.test(id))).toBe(true);
    expect(
      ids.filter((id) => /\/packages\/[\w-]+\/(?:dist|src)\/(?:html\.|info\.|styles[.-])/.test(id)),
    ).toEqual([]);
  });
});

// The built entries, as an app imports them.
describe("named imports", () => {
  it.each(["comark-ui/vue", "comark-ui/html"])(
    "leaves out the box theme when only issuesOf is imported from %s",
    async (entry) => {
      const ids = await modules("virtual:entry", `export { issuesOf } from "${entry}";`);
      expect(ids.length).toBeGreaterThan(0);
      expect(ids.filter((id) => /\/packages\/(?!ui\/)/.test(id))).toEqual([]);
    },
  );

  it.each([
    ["ComarkHtml", "comark-ui/vue"],
    ["ComarkIssues", "comark-ui/vue"],
    ["renderIssues", "comark-ui/html"],
  ])("bundles no block with %s from %s", async (name, entry) => {
    const ids = await modules("virtual:entry", `export { ${name} } from "${entry}";`);
    expect(ids.length).toBeGreaterThan(0);
    // The issues box takes the shared tokens from comark-zoom/theme.
    expect(ids.filter((id) => /\/packages\/(?!ui\/|zoom\/dist\/theme\.)/.test(id))).toEqual([]);
  });
});

/** The modules whose code ends up in the bundle of `input`. */
async function modules(input: string, code?: string) {
  const result = await build({
    root: fileURLToPath(new URL("..", import.meta.url)),
    configFile: false,
    logLevel: "error",
    plugins: [
      {
        name: "entry",
        resolveId: (id) => (id === "virtual:entry" ? id : undefined),
        load: (id) => (id === "virtual:entry" ? code : undefined),
      },
    ],
    build: {
      write: false,
      minify: false,
      lib: { entry: input, formats: ["es"] },
      // Set here too, since `lib.entry` is resolved as a path.
      rollupOptions: { input, external: ["vue", /^node:/] },
    },
  });
  // SAFETY: `write: false` gives the output, in an array of one for the one format.
  const [{ output }] = result as Rolldown.RolldownOutput[];
  return output.flatMap((file) =>
    file.type === "chunk"
      ? Object.entries(file.modules).flatMap(([id, { renderedLength }]) =>
          renderedLength ? [id] : [],
        )
      : [],
  );
}
