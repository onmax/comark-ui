import { readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { parseMarkdown } from "comark";
import { styleMarker } from "../../shared/styles.ts";
import { definePackage } from "../../tsdown.shared.ts";
import { mermaidCss } from "./src/client.ts";
import { issuesCss } from "./src/issues.ts";
import type { Skill } from "./src/skills.ts";
import {
  FOLD_WIDTHS,
  GRID_COLUMNS,
  STACK_COLUMNS,
  STACK_ROWS,
  TABLE_WIDTHS,
  typesetCss,
  typesetStylesheet,
  WEIGHTS,
} from "./src/typeset-css.ts";

const root = new URL("../../skills/", import.meta.url);
const decoder = new TextDecoder("utf-8", { fatal: true });
// Every skill as text for `comark-ui/skills`. A binary file would need bytes in the registry, so it fails the build
// until one is worth that.
const skills: Skill[] = await Promise.all(
  readdirSync(root)
    .filter((name) => statSync(new URL(name, root)).isDirectory())
    .toSorted()
    .map(async (name) => {
      const folder = new URL(`${name}/`, root);
      const files = readdirSync(folder, { recursive: true, encoding: "utf8" })
        .filter((path) => statSync(new URL(path, folder)).isFile())
        .map((path) => {
          try {
            return { path, text: decoder.decode(readFileSync(new URL(path, folder))) };
          } catch {
            throw new Error(
              `skills/${name}/${path} isn't UTF-8 text; comark-ui/skills ships text only.`,
            );
          }
        })
        .toSorted(
          (a, b) =>
            Number(b.path === "SKILL.md") - Number(a.path === "SKILL.md") ||
            a.path.localeCompare(b.path),
        );
      const skill = files.find((file) => file.path === "SKILL.md");
      if (!skill) throw new Error(`skills/${name} has no SKILL.md.`);
      const { frontmatter } = await parseMarkdown(skill.text);
      const { description } = frontmatter;
      if (frontmatter.name !== name || !description)
        throw new Error(`skills/${name}/SKILL.md needs name: ${name} and a description.`);
      // SAFETY: a description is one line of text, which YAML reads as a string.
      return { name, description: description as string, frontmatter, files };
    }),
);
const manifest: unknown = JSON.parse(
  readFileSync(new URL("package.json", import.meta.url), "utf8"),
);
if (!(manifest instanceof Object && "version" in manifest))
  throw new Error("packages/ui/package.json has no version.");
// SAFETY: the workspace test checks that every manifest's version is the shared version string, and this one lists
// its packages in `dependencies`.
const { version, dependencies } = manifest as {
  version: string;
  dependencies: Record<string, string>;
};

// `comark-ui/style.css` is every document plugin's `style.css`, the Mermaid wrapper's styles, and the issues box's: the rules
// the components add on mount, in one file for a page to link or import. The build script refreshes dependencies before
// loading it.
const require = createRequire(import.meta.url);
const stylesheet = [
  ...Object.entries(dependencies)
    .filter(([name, range]) => name !== "comark-chat" && range.startsWith("workspace:"))
    .flatMap(([name]) => {
      // SAFETY: every workspace package's manifest has an `exports` map; publint fails the build of one without.
      const { exports } = require(`${name}/package.json`) as { exports: Record<string, unknown> };
      return "./style.css" in exports
        ? [readFileSync(require.resolve(`${name}/style.css`), "utf8")]
        : [];
    }),
  mermaidCss + styleMarker("mermaid"),
  issuesCss + styleMarker("issues"),
].join("\n");

export default definePackage({
  // comark-pele and Pele are bundled rather than installed; minifying keeps Pele near its published size.
  minify: true,
  entry: [
    "src/index.ts",
    "src/blocks.ts",
    "src/chat-react.ts",
    "src/chat-svelte.ts",
    "src/chat-vue.ts",
    "src/client.ts",
    "src/editor.ts",
    "src/editor-props.ts",
    "src/editor-react.ts",
    "src/editor-vue.ts",
    "src/framework.ts",
    "src/highlighter.ts",
    "src/html.ts",
    "src/html-plugins.ts",
    "src/html-react.ts",
    "src/html-vue.ts",
    "src/info.ts",
    // `comark-ui/vue` re-exports it. In a file of its own, an app that imports only it leaves out the blocks beside it.
    "src/issues-vue.ts",
    "src/issues-of.ts",
    "src/nuxt-ui.ts",
    "src/pele.ts",
    "src/pele-browser.ts",
    "src/skills.ts",
    "src/vue.ts",
    "src/vue-lazy.ts",
    "src/vue-plugins.ts",
    "src/react.ts",
    "src/react-browser.ts",
    "src/react-lazy.ts",
    "src/react-plugins.ts",
    "src/svelte-plugins.ts",
  ],
  define: {
    __COMARK_SKILLS__: JSON.stringify(skills),
    __COMARK_UI_VERSION__: JSON.stringify(version),
  },
  // Svelte entries ship as source, like every package's. The skills ship as folders too, for an app that copies one
  // whole into its own skills, as `vp dlx skills add` would install it.
  copy: [
    { from: "src/svelte", to: "dist" },
    { from: "../../skills", to: "dist" },
  ],
  plugins: [
    {
      // `typesetCss` is built from comments, whitespace, `theme()`, and `shikiDark`; ship the finished string instead
      // of running the builder in every browser page.
      name: "precompiled-typeset-css",
      load(id) {
        if (id !== resolve("src/typeset-css.ts")) return;
        return {
          code: [
            `export const TABLE_WIDTHS = ${JSON.stringify(TABLE_WIDTHS)};`,
            `export const FOLD_WIDTHS = ${JSON.stringify(FOLD_WIDTHS)};`,
            `export const GRID_COLUMNS = ${GRID_COLUMNS};`,
            `export const WEIGHTS = ${WEIGHTS};`,
            `export const STACK_COLUMNS = ${STACK_COLUMNS};`,
            `export const STACK_ROWS = ${STACK_ROWS};`,
            `export const typesetCss: string = ${JSON.stringify(typesetCss)};`,
            `export const typesetStylesheet = (selector = ".comark-typeset"): string => typesetCss.replace("@scope{", \`@scope (\${selector}){\`);`,
          ].join("\n"),
          moduleType: "ts",
        };
      },
    },
    {
      // `comark-ui/typeset.css`, for an app that styles its own Comark content, such as an editor, with the same rules.
      name: "typeset-css",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "typeset.css", source: typesetStylesheet() });
      },
    },
    {
      name: "style-css",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "style.css", source: stylesheet });
        this.emitFile({
          type: "asset",
          fileName: "chat.css",
          source: readFileSync(require.resolve("comark-chat/style.css")),
        });
      },
    },
  ],
});
