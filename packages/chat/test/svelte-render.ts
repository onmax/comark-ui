import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { UIMessage } from "ai";
import { compile } from "svelte/compiler";
import { build } from "vite";
import type { Fixture } from "./fixtures/svelte.ts";

const source = (path: string) => fileURLToPath(new URL(path, import.meta.url));

type Render = (parts: UIMessage["parts"], fixture?: Fixture) => string;
let renderer: Promise<Render> | undefined;

/** Bundles the Svelte components with Svelte itself into one file, so both share Svelte's internals. */
export async function svelteBundle(entry: string, generate: "server" | "client") {
  const result = await build({
    configFile: false,
    logLevel: "error",
    resolve: {
      alias: {
        "comark-chat/client": source("../src/client.ts"),
        "comark-chat": source("../src/index.ts"),
      },
      conditions: ["svelte", "browser"],
    },
    ssr: { noExternal: true, resolve: { conditions: ["svelte"] } },
    plugins: [
      {
        name: "chat-test-svelte",
        transform(code, id) {
          if (id.endsWith(".svelte")) return compile(code, { filename: id, generate }).js;
        },
      },
    ],
    build: {
      write: false,
      minify: false,
      ...(generate === "server"
        ? { ssr: source(entry), rollupOptions: { output: { format: "es" as const } } }
        : { lib: { entry: source(entry), formats: ["iife" as const], name: "fixture" } }),
    },
  });
  const output = (Array.isArray(result) ? result[0]! : result) as {
    output: { type: string; code?: string }[];
  };
  return output.output.find((chunk) => chunk.type === "chunk")!.code!;
}

async function load(): Promise<Render> {
  const dir = await mkdtemp(join(tmpdir(), "comark-chat-svelte-"));
  const file = join(dir, "render.mjs");
  await writeFile(file, await svelteBundle("./fixtures/svelte.ts", "server"));
  try {
    return ((await import(/* @vite-ignore */ pathToFileURL(file).href)) as { render: Render })
      .render;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Server-renders the Svelte `MessageParts`, or a fixture that passes it snippets, for these parts. */
export async function svelte(parts: UIMessage["parts"], fixture?: Fixture) {
  renderer ??= load();
  return (await renderer)(parts, fixture);
}
