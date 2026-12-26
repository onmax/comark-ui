// `comark-ui/style.css` is what a page links so server-rendered blocks are styled before the components mount. It comes
// from the build, so this reads it as a consumer would, through the package's exports.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import autoprefixer from "autoprefixer";
import { mermaidCss } from "comark-ui/client";
import { issuesCss } from "comark-ui/html";
import { transform } from "lightningcss";
import { styleMarker } from "../../../shared/styles.ts";
import postcss from "postcss";
import { expect, it } from "vite-plus/test";

const require = createRequire(import.meta.url);
const read = (path: string) => readFileSync(require.resolve(path), "utf8");
const css = read("comark-ui/style.css");
const { dependencies } = require("comark-ui/package.json") as {
  dependencies: Record<string, string>;
};
const styled = Object.keys(dependencies).filter(
  (name) =>
    name !== "comark-chat" &&
    "./style.css" in
      (require(`${name}/package.json`) as { exports: Record<string, unknown> }).exports,
);

it("holds every document plugin's styles, the Mermaid wrapper's, and the issues box's", () => {
  expect(styled).toEqual(expect.arrayContaining(["comark-code", "comark-tabs", "comark-zoom"]));
  for (const name of styled) expect(css, name).toContain(read(`${name}/style.css`));
  expect(css).toContain(mermaidCss);
  expect(css).toContain(issuesCss);
});

// A bundler's `link` has no `data-comark-<name>`, so each package's sheet ends with the rule its components look for.
it("ends every package's styles with the rule that tells its components the page has them", () => {
  for (const name of styled) {
    const marker = styleMarker(name.replace(/^comark-/, ""));
    expect(read(`${name}/style.css`).endsWith(marker), name).toBe(true);
    expect(css, name).toContain(marker);
  }
  expect(css).toContain(styleMarker("mermaid"));
  expect(css).toContain(styleMarker("issues"));
  expect(read("comark-chat/style.css").endsWith(styleMarker("chat"))).toBe(true);
});

it("ships chat styles separately from the document styles", () => {
  const chat = read("comark-chat/style.css");
  expect(read("comark-ui/chat/style.css")).toBe(chat);
  expect(css).not.toContain(chat);
});

it("keeps every rule in the comark layer", () => {
  for (const sheet of css.split("\n")) expect(sheet).toMatch(/^(@import [^;]+;)*@layer comark\{/);
});

// Vite minifies CSS with lightningcss, and Nuxt runs autoprefixer, so an app that imports the file builds only if both
// read all of it.
it("goes through lightningcss and autoprefixer", async () => {
  const minified = transform({ filename: "style.css", code: Buffer.from(css), minify: true });
  expect(minified.warnings).toEqual([]);
  const prefixed = await postcss([autoprefixer({ overrideBrowserslist: ["defaults"] })]).process(
    css,
    {
      from: undefined,
    },
  );
  expect(prefixed.warnings()).toEqual([]);
});
