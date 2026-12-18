import { createRequire } from "node:module";
import { defineConfig } from "vite-plus";
import { configDefaults } from "vite-plus/test/config";

// Only Vue's bundler build reads the flag, and Node resolves the CommonJS one.
const fromVue = createRequire(
  createRequire(new URL("packages/ui/package.json", import.meta.url)).resolve("vue"),
);
const vueBundlerBuild = Object.fromEntries(
  ["vue", "@vue/runtime-dom", "@vue/runtime-core", "@vue/reactivity", "@vue/shared"].map((name) => [
    name,
    fromVue.resolve(
      `${name}/dist/${name === "vue" ? "vue.runtime" : name.slice(5)}.esm-bundler.js`,
    ),
  ]),
);
const optionsApiOff = "packages/ui/test/editor-options-api.test.ts";

export default defineConfig({
  run: {
    tasks: {
      "packages:build": {
        command: 'pnpm -r --filter "./packages/*" run build',
        cache: {
          input: [
            "packages/*/src/**",
            "packages/*/package.json",
            "packages/*/tsdown.config.ts",
            "packages/*/README.md",
            "packages/*/LICENSE",
            "shared/**",
            "skills/**",
            "tsdown.shared.ts",
            "tsconfig.json",
            "package.json",
            "pnpm-lock.yaml",
            "pnpm-workspace.yaml",
            ".node-version",
            "vite.config.ts",
          ],
          output: ["packages/*/dist/**"],
          env: ["NODE_ENV"],
        },
      },
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: { name: "unit", exclude: [...configDefaults.exclude, optionsApiOff] },
      },
      {
        extends: true,
        define: { __VUE_OPTIONS_API__: false },
        resolve: { alias: vueBundlerBuild },
        test: {
          name: "vue-options-api-off",
          include: [optionsApiOff],
          server: { deps: { inline: [/vue/, /@tiptap/] } },
        },
      },
    ],
  },
  staged: {
    "*": "vp check --fix",
  },
  // oxfmt reads Comark blocks as plain Markdown and breaks them.
  fmt: {
    // comark-bundle's fixtures stand in for a bundler's minified output.
    ignorePatterns: [
      "**/dist/**",
      "**/*.md",
      "packages/bundle/test/fixtures/**",
      "docs/doctor-include/builds/**",
    ],
    // Nitro 3 reads wrangler.jsonc with confbox's parseJSONC, which rejects trailing commas.
    overrides: [{ files: ["wrangler.jsonc"], options: { trailingComma: "none" } }],
  },
  lint: {
    ignorePatterns: [
      "**/dist/**",
      "packages/bundle/test/fixtures/**",
      "docs/doctor-include/builds/**",
    ],
    options: { typeAware: true, typeCheck: false },
  },
});
