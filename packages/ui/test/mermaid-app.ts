import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { compile } from "svelte/compiler";
import { build, type InlineConfig, type Rolldown } from "vite";

const path = (file: string) => fileURLToPath(new URL(file, import.meta.url));
const svelte = (generate: "client" | "server") => ({
  name: "mermaid-app-svelte",
  transform(source: string, id: string) {
    if (id.endsWith(".svelte")) return compile(source, { filename: id, generate }).js;
  },
});

async function chunksOf(config: InlineConfig) {
  const result = await build({
    configFile: false,
    logLevel: "error",
    define: { "process.env.NODE_ENV": '"production"' },
    ...config,
  });
  const { output } = (Array.isArray(result) ? result[0] : result) as Rolldown.RolldownOutput;
  return output.filter((file) => file.type === "chunk");
}

/**
 * The browser build of the diagrams as an app ships it, in files a test can serve one by one, and which of them hold
 * Pele. `src/react-browser.ts` and `Mermaid.svelte` import Pele as a package's `browser` condition does.
 */
export async function mermaidApp() {
  const chunks = await chunksOf({
    plugins: [svelte("client")],
    build: {
      write: false,
      minify: false,
      rollupOptions: {
        input: path("./fixtures/mermaid-app.ts"),
        output: { entryFileNames: "app.js", chunkFileNames: "[name]-[hash].js" },
      },
    },
  });
  return {
    files: new Map(chunks.map((chunk) => [chunk.fileName, chunk.code])),
    pele: new Set(
      chunks
        // The React entry imports Pele's package; the Svelte one reaches it through comark-ui's own bundle of it.
        .filter((chunk) =>
          chunk.moduleIds.some((id) => /\/pele\/dist\/|\/packages\/ui\/dist\/render-/.test(id)),
        )
        .map((chunk) => chunk.fileName),
    ),
  };
}

/**
 * The server's render of one diagram, through the package's own entries as a bundler with these export `conditions`
 * resolves them. With none, a server gets the `default` entries that hold Pele.
 */
export async function mermaidServer(
  conditions: string[] = [],
): Promise<(renderer: string, content: string) => string> {
  const [chunk] = await chunksOf({
    plugins: [svelte("server")],
    ssr: { noExternal: true, resolve: { conditions: ["svelte", ...conditions] } },
    build: {
      write: false,
      minify: false,
      ssr: path("./fixtures/mermaid-server.ts"),
      rollupOptions: { output: { format: "es", codeSplitting: false } },
    },
  });
  const dir = await mkdtemp(join(tmpdir(), "comark-ui-mermaid-server-"));
  try {
    await writeFile(join(dir, "server.mjs"), chunk!.code);
    const { serverRender } = (await import(
      /* @vite-ignore */ pathToFileURL(join(dir, "server.mjs")).href
    )) as typeof import("./fixtures/mermaid-server.ts");
    return serverRender;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
