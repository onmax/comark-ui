import { fileURLToPath } from "node:url";
import { compile } from "svelte/compiler";
import { build } from "vite";

const path = (file: string) => fileURLToPath(new URL(file, import.meta.url));

/** A browser bundle of the real React and Svelte `ComarkHtml`, so a page runs them the way an app does. */
export async function comarkHtmlBundle() {
  const result = await build({
    configFile: false,
    logLevel: "error",
    define: { "process.env.NODE_ENV": '"production"' },
    // The Svelte component ships as source and reaches the shared code through the package; here, its source.
    resolve: { alias: { "comark-ui/framework": path("../src/framework.ts") } },
    plugins: [
      {
        name: "comark-html-test-svelte",
        transform(source, id) {
          if (id.endsWith(".svelte"))
            return compile(source, { filename: id, generate: "client" }).js;
        },
      },
    ],
    build: {
      write: false,
      minify: false,
      lib: {
        entry: path("./fixtures/comark-html-frameworks.ts"),
        formats: ["iife"],
        name: "ComarkHtmlTest",
      },
    },
  });
  // SAFETY: a lib build without `write` returns one output with the bundle's chunk.
  const output = (Array.isArray(result) ? result[0]! : result) as {
    output: { type: string; code?: string }[];
  };
  return output.output.find((chunk) => chunk.type === "chunk")!.code!;
}
