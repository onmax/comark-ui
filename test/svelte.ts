import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { MarkdownDocument } from "comark";
import { build, type Rolldown } from "vite";

type Compile = (
  code: string,
  options: { filename: string; generate: "server" },
) => { js: { code: string } };

// Bundles @comark/svelte with the package's components, so both share Svelte's internals, and renders on the server.
export async function renderSvelte(name: string, compile: Compile, value: MarkdownDocument) {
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
