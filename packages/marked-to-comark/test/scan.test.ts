import { parseSync } from "oxc-parser";
import { describe, expect, it } from "vite-plus/test";
import { rewriteSource, scanSource } from "./support/index.ts";

const names = (source: string, file = "a.ts") =>
  scanSource(source, file).map((setup) => ({
    host: setup.host,
    plugins: setup.plugins.map((plugin) => `${plugin.name}:${plugin.mapping.kind}`),
    calls: setup.calls.map((call) => call.method),
  }));

describe("scanSource", () => {
  it("finds the shared marked, its options and extensions, and every call", () => {
    expect(
      names(`import { marked } from "marked";
import { markedHighlight } from "marked-highlight";
import markedAlert from "marked-alert";
marked.use(markedHighlight({ highlight: (code) => code }), markedAlert());
marked.setOptions({ breaks: true, pedantic: true, renderer: myRenderer });
export const a = (md) => marked.parse(md);
export const b = (md) => marked(md, { gfm: false });
export const c = (md) => marked.parseInline(md);`),
    ).toEqual([
      {
        host: "marked",
        plugins: [
          "marked-highlight:port",
          "marked-alert:plugin",
          "breaks:setup",
          "pedantic:unsupported",
          "renderer:custom",
          "gfm:setup",
        ],
        calls: ["parse", "parse", "parseInline"],
      },
    ]);
  });

  it("finds instances, CommonJS, and named exports", () => {
    expect(
      names(`const { Marked, parse } = require("marked");
const md = new Marked({ gfm: true }, require("marked-footnote")());
module.exports = (s) => md.parse(s) + parse(s);`),
    ).toEqual([
      { host: "marked", plugins: [], calls: ["parse"] },
      { host: "instance", plugins: ["gfm:setup", "marked-footnote:plugin"], calls: ["parse"] },
    ]);
  });

  it("reports options and extensions it can't follow", () => {
    const [setup] = scanSource(
      `import { marked } from "marked";\nmarked.use(...extensions);\nmarked.setOptions(options);\nmarked("x");`,
      "a.ts",
    );
    expect(setup?.unresolved).toContain("spreads a list of extensions");
    expect(setup?.plugins.every((plugin) => plugin.mapping.kind === "custom")).toBe(true);
  });

  it("reads component scripts", () => {
    expect(
      names(
        `<script setup lang="ts">\nimport { marked } from "marked";\nconst html = marked.parse(props.text);\n</script>\n<template><div v-html="html" /></template>`,
        "a.vue",
      ),
    ).toEqual([{ host: "marked", plugins: [], calls: ["parse"] }]);
  });

  it("finds code that works on marked's tokens, and leaves it", () => {
    const source = `import { marked, Lexer } from "marked";\nexport async function a(s: string) { return [marked.lexer(s), new Lexer().lex(s), Lexer.lex(s)]; }\n`;
    expect(names(source)).toEqual([
      { host: "marked", plugins: [], calls: ["tokens", "tokens", "tokens"] },
    ]);
    expect(rewriteSource(source, "a.ts").rewrites.map((rewrite) => rewrite.reason)).toEqual(
      Array(3).fill(expect.stringContaining("works on marked's tokens")),
    );
  });

  it("follows an instance kept on a member", () => {
    expect(
      names(
        `import { Marked } from "marked";\nexport class A { md = null; constructor() { this.md = new Marked({ breaks: true }); } async render(s) { return this.md.parse(s); } }`,
      ),
    ).toEqual([{ host: "instance", plugins: ["breaks:setup"], calls: ["parse"] }]);
  });

  it("reads JSX in a .js file", () => {
    expect(
      names(
        `import { marked } from "marked";\nexport const C = (p) => <div dangerouslySetInnerHTML={{ __html: marked(p.text) }} />;`,
        "c.js",
      ),
    ).toEqual([{ host: "marked", plugins: [], calls: ["parse"] }]);
  });

  it("names the renderer methods an override replaces", () => {
    const [setup] = scanSource(
      `import { marked } from "marked";\nconst renderer = new marked.Renderer();\nrenderer.link = (href) => href;\nmarked.use({ renderer });\nmarked("x");`,
      "a.ts",
    );
    expect(setup?.plugins[0]).toMatchObject({ name: "renderer", methods: ["link"] });
    expect(setup?.plugins[0]?.mapping.note).toContain("Draw `a` with Comark components");
  });

  it("ignores files that don't use marked", () => {
    expect(scanSource(`import { parse } from "other"; parse("x");`, "a.ts")).toEqual([]);
  });
});

const parses = (code: string, file = "a.ts") => parseSync(file, code).errors.length === 0;

describe("rewriteSource", () => {
  it.each([
    "if (enabled) marked.setOptions({ breaks: true });",
    "function configure() { marked.use({ breaks: true }); }",
    "enabled && marked.setOptions({ breaks: true });",
    "marked.options({ breaks: true });",
  ])("leaves configuration whose execution cannot be established: %s", (configuration) => {
    const source = `import { marked } from "marked";\nexport async function render(text, enabled) { ${configuration} return marked(text); }\n`;
    const result = rewriteSource(source, "a.ts");
    expect(result.code).toBe(source);
    expect(result.rewrites[0]?.reason).toMatch(/configuration.*execution order/);
  });

  it("awaits renderHtml where the function is async, and carries options and extensions over", () => {
    const source = `import { marked } from "marked";
import markedAlert from "marked-alert";
marked.use(markedAlert(), { breaks: true });
export async function render(md: string) {
  return marked.parse(md).trim();
}
`;
    const { code, rewrites } = rewriteSource(source, "a.ts");
    expect(rewrites).toEqual([{ file: "a.ts", line: 5, rewritten: true }]);
    expect(code).toBe(`import alert from "comark/plugins/alert";
import { renderHtml } from "@comark/html";
import { comarkOptions } from "marked-to-comark/setup";
export async function render(md: string) {
  return (await renderHtml(md, comarkOptions({ breaks: true, plugins: [alert()] }))).trim();
}
`);
    expect(parses(code)).toBe(true);
    expect(rewriteSource(code, "a.ts").code).toBe(code);
  });

  it("returns the promise where marked was already async", () => {
    const { code } = rewriteSource(
      `import { Marked } from "marked";\nconst md = new Marked({ async: true });\nexport const render = (s: string) => md.parse(s);\n`,
      "a.ts",
    );
    expect(code).toContain("export const render = (s: string) => renderHtml(s, comarkOptions());");
    expect(code).not.toContain("new Marked");
    expect(code).not.toMatch(/from "marked"/);
  });

  it("gives headings ids for marked before v7, unless the setup turned them off", () => {
    const source = `import { marked } from "marked";\nexport const a = async (s: string) => marked(s);\n`;
    expect(rewriteSource(source, "a.ts", { version: "^4.2.0" }).code).toContain(
      'comarkOptions({ headerIds: true, underscoreTags: true, rawAlt: true, expandTabs: "leading" })',
    );
    expect(rewriteSource(source, "a.ts", { version: "^7.0.0" }).code).toContain(
      'comarkOptions({ underscoreTags: true, rawAlt: true, expandTabs: "leading" })',
    );
    expect(rewriteSource(source, "a.ts", { version: "^18.0.0" }).code).toContain("comarkOptions()");
    expect(
      rewriteSource(source.replace("marked(s)", "marked(s, { headerIds: false })"), "a.ts", {
        version: "^4.2.0",
      }).code,
    ).toContain('comarkOptions({ underscoreTags: true, rawAlt: true, expandTabs: "leading" })');
  });

  it.each([
    ["a sync function", `export function a(s: string) { return marked.parse(s); }`, "isn't async"],
    ["the module top", `export const a = marked.parse("x");`, "top of the module"],
    [
      "parseInline",
      `export async function a(s: string) { return marked.parseInline(s); }`,
      "parseInline",
    ],
    [
      "a renderer",
      `marked.use({ renderer: { link() { return ""; } } });\nexport async function a(s: string) { return marked.parse(s); }`,
      "own code",
    ],
    [
      "pedantic",
      `marked.setOptions({ pedantic: true });\nexport async function a(s: string) { return marked.parse(s); }`,
      "no Comark counterpart",
    ],
    [
      "extension options",
      `import markedAlert from "marked-alert";\nmarked.use(markedAlert({ variants: [] }));\nexport async function a(s: string) { return marked.parse(s); }`,
      "doesn't take",
    ],
  ])("leaves a call in %s", (_, body, reason) => {
    const source = `import { marked } from "marked";\n${body}\n`;
    const result = rewriteSource(source, "a.ts");
    expect(result.code).toBe(source);
    expect(result.rewrites[0]?.reason).toContain(reason);
  });

  it("keeps marked.use() for other files that still call the shared marked", () => {
    const source = `import { marked } from "marked";\nmarked.use({ breaks: true });\nexport async function a(s: string) { return marked.parse(s); }\n`;
    const { code } = rewriteSource(source, "a.ts", { callers: ["b.ts"] });
    expect(code).toContain("marked.use({ breaks: true });");
    expect(code).toContain("await renderHtml(s, comarkOptions({ breaks: true }))");
  });

  it("carries marked-highlight's options over to its port, and returns the promise of an async highlighter", () => {
    const source = `import { Marked } from "marked";\nimport { markedHighlight } from "marked-highlight";\nimport hljs from "highlight.js";\nconst md = new Marked(markedHighlight({ async: true, highlight: (code, lang) => hljs.highlight(code, { language: lang }).value }));\nexport const render = (s: string) => md.parse(s);\n`;
    const { code } = rewriteSource(source, "a.ts");
    expect(code).toBe(
      `import hljs from "highlight.js";\nimport { markedHighlight as markedHighlightFromComark } from "marked-to-comark/plugins";\nimport { renderHtml } from "@comark/html";\nimport { comarkOptions } from "marked-to-comark/setup";\nexport const render = (s: string) => renderHtml(s, comarkOptions({ plugins: [markedHighlightFromComark({ async: true, highlight: (code, lang) => hljs.highlight(code, { language: lang }).value })] }));\n`,
    );
    expect(parses(code)).toBe(true);
  });

  it("leaves the shared marked when other files configure it", () => {
    const source = `import { marked } from "marked";\nexport async function a(s: string) { return marked.parse(s); }\n`;
    const result = rewriteSource(source, "a.ts", { shared: ["setup.ts"] });
    expect(result.code).toBe(source);
    expect(result.rewrites[0]?.reason).toContain("setup.ts");
  });

  it.each([
    [
      "a class field",
      `export async function f() { class C { html = marked("x"); } return C; }`,
      "class field",
    ],
    [
      "a parameter default",
      `export async function f(s = marked("x")) { return s; }`,
      "parameter's default",
    ],
    [
      "a shadowed marked",
      `export async function f(marked) { return marked("x"); }`,
      "bound locally",
    ],
  ])("never awaits where it can't, or calls what isn't marked: %s", (_, body, reason) => {
    const source = `import { marked } from "marked";\n${body}\n`;
    expect(rewriteSource(source, "a.ts").rewrites[0]?.reason).toContain(reason);
  });

  it("keeps marked's configuration for an alias that escapes, and imports the copied options use", () => {
    const alias = `import { marked } from "marked";\nmarked.setOptions({ breaks: true });\nexport const other = marked;\nexport async function r(s: string) { return marked(s); }\n`;
    expect(rewriteSource(alias, "a.ts").code).toContain("marked.setOptions({ breaks: true });");
    const copied = `import { Marked, Renderer } from "marked";\nimport { markedHighlight } from "marked-highlight";\nconst md = new Marked(markedHighlight({ highlight: (code) => new Renderer().text({ text: code }) }));\nexport async function r(s: string) { return md.parse(s); }\n`;
    expect(rewriteSource(copied, "a.ts").code).toContain(
      `import { Marked, Renderer } from "marked";`,
    );
  });

  it("sees through TypeScript wrappers, namespace constructors, and class fields", () => {
    expect(
      names(`import { marked } from "marked";\n(marked as any).setOptions({ breaks: true });`)[0]
        ?.plugins,
    ).toEqual(["breaks:setup"]);
    expect(
      names(
        `import * as M from "marked";\nconst md = new M.Marked();\nexport async function r(s) { return md.parse(s); }`,
      ),
    ).toEqual([{ host: "instance", plugins: [], calls: ["parse"] }]);
    expect(
      names(
        `import { Marked } from "marked";\nexport class A { md = new Marked(); async r(s) { return this.md.parse(s); } }`,
      ),
    ).toEqual([{ host: "instance", plugins: [], calls: ["parse"] }]);
  });

  it("gives each call its own options, after the setup's", () => {
    const source = `import { marked } from "marked";\nexport async function f(s: string) { return [marked(s, { breaks: true }), marked(s, { breaks: true })]; }\nmarked.setOptions({ breaks: false });\n`;
    expect(
      rewriteSource(source, "a.ts", { version: "^18.0.0" }).code.match(/breaks: true/g),
    ).toHaveLength(2);
  });

  it("leaves CommonJS", () => {
    const source = `const { marked } = require("marked");\nexports.a = async (s) => marked(s);\n`;
    expect(rewriteSource(source, "a.js").rewrites[0]?.reason).toContain("CommonJS");
  });

  it("keeps the marked import while other code still uses it", () => {
    const source = `import { marked } from "marked";\nexport async function a(s: string) { return marked.parse(s); }\nexport function b(s: string) { return marked.parse(s); }\n`;
    const { code } = rewriteSource(source, "a.ts");
    expect(code).toContain(`import { marked } from "marked";`);
    expect(code).toContain("return await renderHtml(s, comarkOptions());");
    expect(code).toContain("return marked.parse(s);");
  });

  it("preserves the full script tag when a Vue generic contains an angle bracket", () => {
    const tag = '<script setup lang="ts" generic="T extends Record<string, unknown>">';
    const source = `${tag}\nimport { marked } from "marked";\nasync function render(text: string) { return marked(text); }\n</script>`;
    const { code, rewrites } = rewriteSource(source, "Note.vue");
    expect(rewrites).toMatchObject([{ line: 3, rewritten: true }]);
    expect(code.startsWith(tag)).toBe(true);
    expect(code).toContain("return await renderHtml(text, comarkOptions());");
  });

  it("rewrites a Svelte component's script", () => {
    const source = `<script>\n  import { marked } from "marked";\n  export let text;\n  let html = "";\n  async function load() { html = marked(text); }\n</script>\n{@html html}\n`;
    const { code } = rewriteSource(source, "a.svelte");
    expect(code).toContain("html = await renderHtml(text, comarkOptions());");
    expect(code).not.toContain(`from "marked"`);
  });

  it.each(["\n", "\r\n"])("numbers lines for hits on the first and last line (%j)", (eol) => {
    const source = [
      "export const first = (md) => marked.parse(md);",
      "",
      "",
      'import { marked } from "marked";',
      "export const last = (md) => marked.parse(md);",
    ].join(eol);
    expect(scanSource(source, "a.ts")[0]?.calls.map((call) => call.line)).toEqual([1, 5]);
  });
});
