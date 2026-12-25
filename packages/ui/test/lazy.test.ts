import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MarkdownDocument as ReactDocument } from "@comark/react";
import { parseMarkdown } from "comark";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { prerender } from "react-dom/static";
import { compile } from "svelte/compiler";
import { build, type InlineConfig, type Rolldown } from "vite";
import { describe, expect, it } from "vite-plus/test";
import react from "../src/react.ts";
import { components as reactLazy } from "../src/react-lazy.ts";
import { plugins as reactPlugins } from "../src/react-plugins.ts";
import { plugins as sveltePlugins } from "../src/svelte-plugins.ts";
import offline from "./fixtures/offline.ts";

const markdown = [
  "> [!TIP]\n> Read this.",
  "::steps\n### Install\nRun it.\n::",
  "::code-group\n```sh [pnpm]\npnpm add x\n```\n```sh [npm]\nnpm i x\n```\n::",
  "![A cat](/cat.png)",
  '::card{title="Docs" to="/guide"}\nRead it.\n::',
  "```csv\nBird,Seen\nHeron,2\n```",
  "```mermaid\nflowchart LR\n  Draft --> Review\n```",
  "::chart{type=bar}\n| Bird | Seen |\n| --- | --- |\n| Heron | 2 |\n::",
].join("\n\n");

const path = (file: string) => fileURLToPath(new URL(file, import.meta.url));

// The Svelte entries ship as source: compiled here as an app would, reaching the shared code in src rather than dist.
const svelte = (generate: "server" | "client"): InlineConfig => ({
  resolve: {
    alias: { "comark-ui/framework": path("../src/framework.ts") },
    conditions: ["svelte", "browser"],
  },
  ssr: { noExternal: true, resolve: { conditions: ["svelte"] } },
  plugins: [
    {
      name: "lazy-test-svelte",
      transform(code, id) {
        if (id.endsWith(".svelte")) return compile(code, { filename: id, generate }).js;
      },
    },
  ],
});

async function chunksOf(config: InlineConfig) {
  const result = await build({ configFile: false, logLevel: "error", ...config });
  // SAFETY: `write: false` gives the output, in an array of one for a library's one format.
  const { output } = (Array.isArray(result) ? result[0] : result) as Rolldown.RolldownOutput;
  return output.filter((file) => file.type === "chunk");
}

/** A library build of one entry: the modules its page loads up front, and every chunk. */
async function bundle(entry: string, external: (string | RegExp)[], config: InlineConfig = {}) {
  const chunks = await chunksOf({
    ...config,
    build: {
      write: false,
      minify: false,
      lib: { entry: path(entry), formats: ["es"] },
      rollupOptions: { external },
    },
  });
  const loaded = new Set<string>();
  const load = (name: string) => {
    if (loaded.has(name)) return;
    loaded.add(name);
    chunks.find((chunk) => chunk.fileName === name)?.imports.forEach(load);
  };
  for (const chunk of chunks) if (chunk.isEntry) load(chunk.fileName);
  return {
    chunks,
    modules: chunks.flatMap((chunk) => chunk.moduleIds),
    eager: chunks.filter((chunk) => loaded.has(chunk.fileName)).flatMap((chunk) => chunk.moduleIds),
  };
}

/**
 * An app that also parses documents puts each package's parse plugin in a chunk of its own. No chunk that draws a
 * block may import one, or a page would download the parsers along with its first block.
 */
async function parsersLoadedByBlocks(
  entry: string,
  renderers: RegExp,
  external: (string | RegExp)[],
  config: InlineConfig = {},
) {
  const { chunks } = await bundle(entry, external, config);
  const plugin = /\/packages\/(?!ui\/)[\w-]+\/dist\/(?:src-[\w-]+|index)\.mjs$/;
  const drawing = chunks.filter((chunk) => chunk.moduleIds.some((id) => renderers.test(id)));
  expect(drawing.length).toBeGreaterThan(30);
  expect(chunks.some((chunk) => chunk.moduleIds.some((id) => plugin.test(id)))).toBe(true);
  const loaded = new Set<string>();
  const load = (name: string) => {
    if (loaded.has(name)) return;
    loaded.add(name);
    chunks.find((chunk) => chunk.fileName === name)?.imports.forEach(load);
  };
  for (const chunk of drawing) load(chunk.fileName);
  return chunks
    .filter((chunk) => loaded.has(chunk.fileName))
    .flatMap((chunk) => chunk.moduleIds.filter((id) => plugin.test(id)));
}

// A block package's renderer entry, and what Vega, Flint, and Pele bring.
const block = (framework: string) =>
  new RegExp(`/packages/(?!ui/)[\\w-]+/(?:dist|src)/${framework}(?:-renderers)?[./]`);
const heavy = /\/(?:vega(?:-lite)?|flint-chart|pele)\//;

describe("comark-ui/react/lazy", () => {
  it("has the components of comark-ui/react", () => {
    expect(Object.keys(reactLazy).sort()).toEqual(Object.keys(react(offline).components).sort());
  });

  it("arrives drawn from a server renderer that waits for Suspense", async () => {
    const value = await parseMarkdown(markdown, { plugins: react(offline).plugins });
    const { prelude } = await prerender(
      createElement(ReactDocument, { value, components: reactLazy }),
      // React moves a large block to the end of the response and swaps it in with a script.
      { progressiveChunkSize: Infinity },
    );
    const lazy = await new Response(prelude).text();
    const eager = renderToString(
      createElement(ReactDocument, { value, components: react(offline).components }),
    );
    // The Suspense boundaries are comments, and useId counts them.
    const plain = (html: string) =>
      html.replaceAll(/<!--\/?\$-->/g, "").replaceAll(/_[Rr]_\w+_/g, "_r_");
    expect(plain(lazy)).toBe(plain(eager));
    expect(lazy).toContain('class="cch"');
    expect(lazy).toContain('class="cmm"');
  });

  it("loads each block's package only when a document renders it", async () => {
    const { eager, modules, chunks } = await bundle("../src/react-lazy.ts", [/^react(?:\/|$)/]);
    // The Mermaid wrapper's bar and styles and the typeset styles are about 19 kB a page renders without them.
    const ownBlock = /\/packages\/ui\/src\/(?:client|typeset-css|react-mermaid|react-typeset)\.ts$/;
    expect(
      eager.filter((id) => block("react").test(id) || ownBlock.test(id) || heavy.test(id)),
    ).toEqual([]);
    expect(modules.some((id) => block("react").test(id))).toBe(true);
    expect(modules.some((id) => heavy.test(id))).toBe(true);
    // A lazy document is already parsed. Loading a block should leave its default export (the parser) out.
    expect(
      chunks
        .filter((chunk) => chunk.exports.includes("default"))
        .flatMap((chunk) => chunk.moduleIds.filter((id) => block("react").test(id))),
    ).toEqual([]);
  });

  it("loads no parse plugin with a block, in an app that parses documents elsewhere", async () => {
    expect(
      await parsersLoadedByBlocks(
        "./fixtures/lazy-react-with-parser.ts",
        /\/packages\/(?!ui\/)[\w-]+\/dist\/react(?:-renderers)?\.mjs$/,
        [/^react(?:\/|$)/],
      ),
    ).toEqual([]);
  });
});

describe("comark-ui/vue/lazy", () => {
  it("loads no parse plugin with a block, in an app that parses documents elsewhere", async () => {
    expect(
      await parsersLoadedByBlocks(
        "./fixtures/lazy-vue-with-parser.ts",
        /\/packages\/(?!ui\/)[\w-]+\/dist\/vue(?:-renderers)?\.mjs$/,
        [/^vue(?:\/|$)/],
      ),
    ).toEqual([]);
  });
});

describe("comark-ui/svelte/lazy", () => {
  it("is empty on the server until preload() has loaded the document's blocks, then as comark-ui/svelte", async () => {
    const chunks = await chunksOf({
      ...svelte("server"),
      build: {
        write: false,
        minify: false,
        ssr: path("./fixtures/svelte-lazy-server.ts"),
        // One file to import; a block's package still arrives through a promise.
        rollupOptions: { output: { format: "es", codeSplitting: false } },
      },
    });
    const dir = await mkdtemp(join(tmpdir(), "comark-ui-svelte-lazy-"));
    try {
      const entry = "render.mjs";
      await writeFile(join(dir, entry), chunks[0]!.code);
      // SAFETY: the exports of the fixture this built.
      const server = (await import(
        /* @vite-ignore */ pathToFileURL(join(dir, entry)).href
      )) as typeof import("./fixtures/svelte-lazy-server.ts");
      expect(server.tags.lazy.sort()).toEqual(server.tags.eager.sort());

      const value = await parseMarkdown(markdown, { plugins: sveltePlugins(offline) });
      const pending = server.render(value, true);
      expect(pending).toContain("comark-content");
      expect(pending).not.toContain('class="cch"');
      expect(pending).not.toContain("Read this.");

      await server.preload(value);
      // Each lazy block sits in an `{#if}`, which leaves a comment pair.
      const plain = (html: string) => html.replaceAll(/<!--.*?-->/g, "");
      expect(plain(server.render(value, true))).toBe(plain(server.render(value, false)));
      expect(server.render(value, true)).toContain('class="cch"');
      // The server's render draws the diagram, with Pele loaded up front on its side of the package's exports.
      expect(server.render(value, false)).toContain(
        '<svg xmlns="http://www.w3.org/2000/svg" class="pele pele-flowchart"',
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("loads Pele in comark-ui/svelte only when a document has a diagram, and draws it in a server render", async () => {
    const pele = /\/packages\/ui\/dist\/(?:render-|pele\.mjs)/;
    const { eager, modules } = await bundle(
      "../src/svelte/index.js",
      [/^svelte(?:\/|$)/],
      svelte("client"),
    );
    expect(eager.filter((id) => pele.test(id))).toEqual([]);
    expect(modules.some((id) => pele.test(id))).toBe(true);
    const server = await bundle("../src/svelte/index.js", [/^svelte(?:\/|$)/], {
      ...svelte("server"),
      resolve: { alias: svelte("server").resolve?.alias, conditions: ["svelte"] },
    });
    expect(server.eager.some((id) => pele.test(id))).toBe(true);
  }, 60_000);

  it("loads each block's package only when a document renders it", async () => {
    const { eager, modules } = await bundle(
      "../src/svelte/lazy.js",
      [/^svelte(?:\/|$)/],
      svelte("client"),
    );
    const ownBlock =
      /\/packages\/ui\/(?:src\/svelte\/(?:Mermaid|Typeset)\.svelte|dist\/(?:client|pele))/;
    expect(
      eager.filter((id) => block("svelte").test(id) || ownBlock.test(id) || heavy.test(id)),
    ).toEqual([]);
    expect(modules.some((id) => block("svelte").test(id))).toBe(true);
    expect(modules.some((id) => ownBlock.test(id))).toBe(true);
  });

  it("loads no parse plugin with a block, in an app that parses documents elsewhere", async () => {
    expect(
      await parsersLoadedByBlocks(
        "./fixtures/lazy-svelte-with-parser.ts",
        /\/packages\/(?!ui\/)[\w-]+\/dist\/svelte\/(?:index|renderers)\.js$/,
        [/^svelte(?:\/|$)/],
        svelte("client"),
      ),
    ).toEqual([]);
  });
});

describe.each([
  ["react", reactPlugins, "../src/react-plugins.ts"],
  ["svelte", sveltePlugins, "../src/svelte-plugins.ts"],
] as const)("comark-ui/%s/plugins", (framework, plugins, entry) => {
  it(`parses as comark-ui/${framework} does, without loading renderers or editor metadata`, async () => {
    // The Svelte preset is Svelte source, which its own test compiles; all three presets take the same plugins.
    expect(plugins(offline).map((plugin) => plugin.name)).toEqual(
      react(offline).plugins.map((plugin) => plugin.name),
    );
    expect(await parseMarkdown(markdown, { plugins: plugins(offline) })).toEqual(
      await parseMarkdown(markdown, { plugins: react(offline).plugins }),
    );
    const { chunks, modules } = await bundle(entry, [/^(?:react|svelte)(?:\/|$)/]);
    expect(
      chunks.flatMap((chunk) => chunk.imports).filter((id) => /^(?:react|svelte)/.test(id)),
    ).toEqual([]);
    expect(
      modules.filter((id) =>
        /\/packages\/[\w-]+\/(?:dist|src)\/(?:info\.|(?:react|svelte)(?:[./]|-(?!plugins\.)))/.test(
          id,
        ),
      ),
    ).toEqual([]);
  });
});
