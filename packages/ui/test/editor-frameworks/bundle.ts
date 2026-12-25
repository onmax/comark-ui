import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { compile, compileModule } from "svelte/compiler";
import { build, type InlineConfig, type Rolldown } from "vite";

export type Framework = "vue" | "react" | "svelte";

const source = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** The built package's entries are the sources here, so a test sees an edit without a build. */
const alias = {
  "comark-ui/editor": source("../../src/editor.ts"),
  "comark-ui/editor/props": source("../../src/editor-props.ts"),
  "comark-ui/client": source("../../src/client.ts"),
  "comark-ui/framework": source("../../src/framework.ts"),
};

function options(generate: "client" | "server"): InlineConfig {
  return {
    configFile: false,
    logLevel: "error",
    resolve: { alias, conditions: ["svelte", ...(generate === "client" ? ["browser"] : [])] },
    ssr: { noExternal: true, resolve: { conditions: ["svelte"] } },
    plugins: [
      {
        name: "editor-frameworks-svelte",
        transform(code: string, id: string) {
          if (id.endsWith(".svelte")) return compile(code, { filename: id, generate }).js;
          if (/\.svelte\.[jt]s$/.test(id))
            return compileModule(code, { filename: id, generate }).js;
        },
      },
    ],
  };
}

async function bundle(config: Awaited<ReturnType<typeof build>>) {
  const { output } = (Array.isArray(config) ? config[0] : config) as Rolldown.RolldownOutput;
  return output.find((chunk) => chunk.type === "chunk")!.code;
}

/**
 * One framework's fixture as a script that sets `window.fixture`, with the framework in it. React's StrictMode only
 * mounts twice in development, so the bundle is built that way. The editor's fixtures are the default; another suite
 * passes its own entry.
 */
export async function clientBundle(framework: Framework, entry = source(`./${framework}.ts`)) {
  return bundle(
    await build({
      ...options("client"),
      define: { "process.env.NODE_ENV": '"development"', __VUE_PROD_DEVTOOLS__: "false" },
      build: {
        write: false,
        minify: false,
        lib: { entry, formats: ["iife"], name: "fixture" },
      },
    }),
  );
}

/** What a server render gives, from a bundle that runs in Node. The editor's entries are the default. */
export async function serverRender(
  framework: Framework,
  markdown: string,
  entry = source(`./server-${framework}.ts`),
) {
  const code = await bundle(
    await build({
      ...options("server"),
      build: {
        write: false,
        minify: false,
        ssr: entry,
        rollupOptions: { output: { format: "es" } },
      },
    }),
  );
  const dir = await mkdtemp(join(tmpdir(), `comark-editor-${framework}-`));
  try {
    const file = join(dir, "render.mjs");
    await writeFile(file, code);
    const { render } = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as {
      render: (markdown: string) => string | Promise<string>;
    };
    return await render(markdown);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
