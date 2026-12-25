// A browser build that bundles every dependency, as Waku's client build does, stops on any import of a Node built-in it
// can see, also one behind `await import()`. The packages that read files from disk reach comark-ui's browser bundle,
// so they import Node modules only through `nodeImport`, whose specifier a bundler can't see.
import { build } from "vite";
import { expect, it } from "vite-plus/test";

const packages = ["bundle", "cast", "include", "table", "tests"];

it.each(packages)(
  "comark-%s bundles for the browser with no Node module",
  async (folder) => {
    const input = new URL(`../packages/${folder}/src/index.ts`, import.meta.url).pathname;
    await expect(
      build({
        configFile: false,
        logLevel: "silent",
        resolve: { noExternal: true },
        build: {
          write: false,
          rollupOptions: { input, external: (id) => !id.startsWith("node:") && !/^[./]/.test(id) },
        },
      }),
    ).resolves.toBeDefined();
  },
  60_000,
);
