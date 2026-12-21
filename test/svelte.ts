import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { MarkdownDocument } from "comark";
import type { Rolldown } from "vite";
import { expect } from "vite-plus/test";

type Compile = (
  code: string,
  options: { filename: string; generate: "server" },
) => { js: { code: string } };

export async function expectSvelteToCompile(
  testUrl: string,
  compile: Compile,
  filename: string,
  message?: string,
) {
  const source = await readFile(new URL(`../src/svelte/${filename}`, testUrl), "utf8");
  expect(() => compile(source, { filename, generate: "server" }), message).not.toThrow();
}

export async function expectSvelteComponentsAndImports(testUrl: string, compile: Compile) {
  const folder = new URL("../src/svelte/", testUrl);
  const files = (await readdir(folder)).filter((file) => file.endsWith(".svelte"));
  for (const file of files) await expectSvelteToCompile(testUrl, compile, file);

  const imported = new Set<string>();
  for (const file of [...files, "index.js"])
    for (const [, name = ""] of (await readFile(new URL(file, folder), "utf8")).matchAll(
      /from "\.\/(\w+\.svelte)"/g,
    ))
      imported.add(name);
  expect(imported.size).toBeGreaterThan(0);
  expect([...imported].filter((name) => !files.includes(name))).toEqual([]);
}

// Bundles @comark/svelte with the package's components, so both share Svelte's internals, and renders on the server.
export async function renderSvelte(name: string, compile: Compile, value: MarkdownDocument) {
  const { build } = await import("vite");
  const source = (path: string) =>
    fileURLToPath(new URL(`../packages/${name}/${path}`, import.meta.url));
  const result = await build({
    configFile: false,
    logLevel: "error",
    resolve: {
      alias: {
        [`comark-${name}/client`]: source("src/client.ts"),
        [`comark-${name}`]: source("src/index.ts"),
      },
      conditions: ["svelte"],
    },
    ssr: { noExternal: true, resolve: { conditions: ["svelte"] } },
    plugins: [
      {
        name: `${name}-test-svelte`,
        transform(code, id) {
          if (id.endsWith(".svelte")) return compile(code, { filename: id, generate: "server" }).js;
        },
      },
    ],
    build: {
      write: false,
      minify: false,
      ssr: source("test/fixtures/svelte-server.ts"),
      rollupOptions: { output: { format: "es" } },
    },
  });
  const { output } = (Array.isArray(result) ? result[0] : result) as Rolldown.RolldownOutput;
  const dir = await mkdtemp(join(tmpdir(), `comark-${name}-svelte-`));
  try {
    const file = join(dir, "render.mjs");
    await writeFile(file, output.find((chunk) => chunk.type === "chunk")!.code);
    const { render } = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as {
      render: (document: MarkdownDocument) => string;
    };
    return render(value);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
