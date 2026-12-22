import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";
import { check } from "../src/check.ts";
import { formatFindings } from "../src/report.ts";

function project(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "remark-to-comark-"));
  // A synthetic root for CLI discovery, so a checkout above the temporary directory doesn't become the fixture root.
  writeFileSync(join(root, ".git"), "fixture");
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const fixture = project({
  "src/package.json": "{}",
  "src/render.ts": `import { remark } from "remark";\nimport html from "remark-html";\nimport rehypeAutolinkHeadings from "rehype-autolink-headings";\nimport mine from "./mine.js";\nexport const a = async (md: string) => String(await remark().use(html).process(md));\nexport const b = async (other: string) => String(await remark().use(mine).use(html).process(other));\nexport const c = [rehypeAutolinkHeadings];\n`,
  "astro.config.mjs": `import remarkToc from "remark-toc";\nexport default { markdown: { remarkPlugins: [remarkToc] } };\n`,
  "docs/a.md": "# A\n\nSet {value} first.\n",
  "docs/b.md": "# B\n\nPlain.\n",
  "docs/c.mdx": "<Callout />\n",
});

describe("check", () => {
  it.each([
    "remarkPlugins={getPlugins()}",
    "remarkPlugins={enabled ? [gfm] : []}",
    "remarkPlugins={config.remarkPlugins}",
    "remarkPlugins={plugins}",
    "remarkPlugins={[...getPlugins()]}",
    "{...props}",
  ])(
    "refuses an unresolved ReactMarkdown plugin list in content --write: %s",
    async (attribute) => {
      const root = project({
        "view.tsx": `import Markdown from "react-markdown"; export const C = () => <Markdown ${attribute} />;`,
        "doc.md": "{x}\n",
      });
      const result = spawnSync(
        process.execPath,
        [fileURLToPath(new URL("../src/cli.ts", import.meta.url)), "content", "doc.md", "--write"],
        { cwd: root, encoding: "utf8" },
      );
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("RTC0303");
      expect(result.stderr).toContain("can't be statically enumerated");
      expect(readFileSync(join(root, "doc.md"), "utf8")).toBe("{x}\n");
      expect(
        (await check(root)).find((finding) => finding.code === "RTC0303")?.params.reason,
      ).toContain("can't be statically enumerated");
    },
  );

  it.each([
    ["const enabled = true;", "[enabled && gfm]"],
    ["const enabled = false;", "[enabled ? gfm : other]"],
    ["const getPlugin = () => gfm;", "[getPlugin()]"],
    ["const getPlugin = () => gfm;", "[[getPlugin(), {}]]"],
    ["const plugins = []; plugins.push(gfm);", "plugins"],
    ["const plugins = []; plugins[0] = gfm;", "plugins"],
    ["let plugins = [gfm]; plugins = [];", "plugins"],
    ["const plugins = [gfm]; const alias = plugins; alias.length = 0;", "plugins"],
    ["const plugins = [[gfm, {}]]; const copy = [...plugins]; copy[0][0] = other;", "plugins"],
  ])(
    "refuses unproven plugin-array contents in content --write: %s %s",
    async (declaration, expression) => {
      const root = project({
        "view.tsx": `import Markdown from "react-markdown"; import gfm from "remark-gfm"; import other from "remark-math"; ${declaration} export const C = () => <Markdown remarkPlugins={${expression}} />;`,
        "doc.md": "~a~ {x}\n",
      });
      const result = spawnSync(
        process.execPath,
        [fileURLToPath(new URL("../src/cli.ts", import.meta.url)), "content", "doc.md", "--write"],
        { cwd: root, encoding: "utf8" },
      );
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("RTC0303");
      expect(result.stderr).toContain("can't be statically enumerated");
      expect(readFileSync(join(root, "doc.md"), "utf8")).toBe("~a~ {x}\n");
      expect(
        (await check(root)).find((finding) => finding.code === "RTC0303")?.params.reason,
      ).toContain("can't be statically enumerated");
    },
  );

  it.each(["", "remarkPlugins={[]}"])(
    "keeps literal single tildes for a proven GFM-less ReactMarkdown setup in content --write: %s",
    (attribute) => {
      const root = project({
        "view.tsx": `import Markdown from "react-markdown"; export const C = () => <Markdown ${attribute} />;`,
        "doc.md": "~a~\n",
      });
      execFileSync(
        process.execPath,
        [fileURLToPath(new URL("../src/cli.ts", import.meta.url)), "content", "doc.md", "--write"],
        { cwd: root },
      );
      expect(readFileSync(join(root, "doc.md"), "utf8")).toBe("~a~\n");
    },
  );

  it.each([
    ["const plugins = [];", "~a~\n"],
    ["const base = [gfm]; const plugins = [...base];", "~~a~~\n"],
    ["const plugins = [[gfm]];", "~~a~~\n"],
  ])("migrates content with a proven local plugin array: %s", (declaration, expected) => {
    const root = project({
      "view.tsx": `import Markdown from "react-markdown"; import gfm from "remark-gfm"; ${declaration} export const C = () => <Markdown remarkPlugins={plugins} />;`,
      "doc.md": "~a~\n",
    });
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL("../src/cli.ts", import.meta.url)), "content", "doc.md", "--write"],
      { cwd: root },
    );
    expect(readFileSync(join(root, "doc.md"), "utf8")).toBe(expected);
  });

  it.each([
    [
      "view.tsx",
      `import Markdown from "react-markdown"; import gfm from "remark-gfm"; const plugins = [[gfm, { singleTilde: false }]]; export const C = () => <Markdown remarkPlugins={plugins} />;`,
      "~a~\n",
      "remark-gfm",
    ],
    [
      "astro.config.ts",
      `import gfm from "remark-gfm"; export default { markdown: { remarkPlugins: [[gfm, { singleTilde: false }]] } };`,
      "~a~\n",
      "remark-gfm",
    ],
    [
      "render.ts",
      `import { remark } from "remark"; import math from "remark-math"; export const f = (md: string) => remark().use(math, { singleDollarTextMath: false }).process(md);`,
      "$x_{i}$ {y}\n",
      "remark-math",
    ],
  ])(
    "refuses syntax plugin options instead of using defaults in content --write: %s",
    async (file, source, markdown, plugin) => {
      const root = project({ [file]: source, "doc.md": markdown });
      const result = spawnSync(
        process.execPath,
        [fileURLToPath(new URL("../src/cli.ts", import.meta.url)), "content", "doc.md", "--write"],
        { cwd: root, encoding: "utf8" },
      );
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("RTC0303");
      expect(result.stderr).toContain(`options for ${plugin}`);
      expect(readFileSync(join(root, "doc.md"), "utf8")).toBe(markdown);
      expect(
        (await check(root)).find((finding) => finding.code === "RTC0303")?.params.reason,
      ).toContain(`options for ${plugin}`);
    },
  );

  it("scopes syntax plugins and alert/emoji flags to their site for check and content --write", async () => {
    const root = project({
      "a/astro.config.ts": `export default { markdown: { remarkPlugins: [] } };`,
      "b/astro.config.ts": `import directive from "remark-directive"; import alerts from "remark-github-blockquote-alert"; import emoji from "remark-gemoji"; export default { markdown: { remarkPlugins: [directive, alerts, emoji] } };`,
      "a/doc.md": ":note[hello] :smile:\n\n> [!NOTE]\n> text\n",
      "b/doc.md": ":note[hello] :smile:\n\n> [!NOTE]\n> text\n",
    });
    const findings = await check(root);
    expect(
      findings.some((finding) => finding.code === "RTC0302" && finding.file === "a/doc.md"),
    ).toBe(true);
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL("../src/cli.ts", import.meta.url)), "content", "**/*.md", "--write"],
      { cwd: root },
    );
    expect(readFileSync(join(root, "a/doc.md"), "utf8")).toBe(
      "\\:note\\[hello\\] \\:smile:\n\n> \\[!NOTE\\]\n> text\n",
    );
    expect(readFileSync(join(root, "b/doc.md"), "utf8")).toBe(
      ":note[hello] :smile:\n\n> [!NOTE]\n> text\n",
    );
  }, 30000);

  it("refuses ambiguous ownership while still writing files in an independent package", async () => {
    const root = project({
      "view.tsx": `import Markdown from "react-markdown"; import gfm from "remark-gfm"; export const C = () => <><Markdown remarkPlugins={[]} /><Other remarkPlugins={[gfm]} /></>;`,
      "doc.md": "~a~ {x}\n",
      "independent/package.json": "{}",
      "independent/doc.md": "{x}\n",
    });
    expect(
      (await check(root)).find((finding) => finding.code === "RTC0303")?.params.reason,
    ).toContain("disagree");
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("../src/cli.ts", import.meta.url)), "content", "**/*.md", "--write"],
      { cwd: root, encoding: "utf8" },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("disagree");
    expect(readFileSync(join(root, "doc.md"), "utf8")).toBe("~a~ {x}\n");
    expect(readFileSync(join(root, "independent/doc.md"), "utf8")).toBe("\\{x}\n");
  }, 30000);

  it("counts a Docusaurus site's .md files as MDX unless its config sets markdown.format to detect", async () => {
    const site = (config: string) =>
      project({
        "website/docusaurus.config.ts": config,
        "website/docs/a.md": "Set {value} first.\n",
        "README.md": "Set {value} first.\n",
      });
    const mdx = await check(site("export default { title: 'x' };\n"));
    expect(mdx.map((finding) => `${finding.code} ${finding.file}`)).toEqual([
      "RTC0302 README.md",
      "RTC0301 website/docs/a.md",
    ]);
    expect(mdx[1]!.params).toMatchObject({ count: 1, docusaurus: 1 });
    const detect = await check(site("export default { markdown: { format: 'detect' } };\n"));
    expect(detect.map((finding) => `${finding.code} ${finding.file}`)).toEqual([
      "RTC0302 README.md",
      "RTC0302 website/docs/a.md",
    ]);
  });

  it("reports every kind of finding with its code", async () => {
    const codes = (await check(fixture)).map(
      (finding) => `${finding.code} ${finding.file}:${finding.line}`,
    );
    expect(codes).toEqual(
      expect.arrayContaining([
        "RTC0101 astro.config.mjs:2",
        "RTC0102 astro.config.mjs:2",
        "RTC0105 src/render.ts:6",
        "RTC0201 src/render.ts:6",
        "RTC0202 src/render.ts:5",
        "RTC0302 docs/a.md:3",
        "RTC0301 docs/c.mdx:1",
      ]),
    );
    expect(codes.some((code) => code.includes("docs/b.md"))).toBe(false);
  });

  it("says what each finding means, what to do, and where the docs are", async () => {
    const [finding] = JSON.parse(formatFindings(await check(fixture), { json: true })) as {
      code: string;
      why: string;
      fix: string;
      docs: string;
    }[];
    expect(finding).toMatchObject({
      why: expect.any(String),
      fix: expect.any(String),
      docs: expect.stringContaining("/remark-to-comark/diagnostics#rtc"),
    });
  });

  it("points comark-ui counterparts at their docs and the skill", async () => {
    const text = formatFindings(await check(fixture), { verbose: true });
    expect(text).toContain("comark-outline (https://comark-ui.onmax.me/outline)");
    expect(text).toContain("npx skills add onmax/comark-ui");
  });

  it("ends with what wasn't migrated and what to run next", async () => {
    const text = formatFindings(await check(fixture));
    expect(text).toContain("Not migrated:");
    expect(text).toContain("framework or component setups are reported, not rewritten (RTC0101)");
    expect(text).toContain("MDX is left as it is (RTC0301)");
    expect(text).toContain('remark-to-comark content "**/*.{md,mdx}" --write');
  });

  it("writes paths and commands relative to where the check ran", async () => {
    const findings = await check(fixture, undefined, { display: "site" });
    expect(findings.find((finding) => finding.code === "RTC0302")).toMatchObject({
      file: "site/docs/a.md",
    });
    const text = formatFindings(findings, { root: "site", verbose: true });
    expect(text).toContain('remark-to-comark content "site/docs/a.md" --write');
    expect(text).toContain('remark-to-comark rewrite "site" --write');
  });

  it("reads Docusaurus's markdown.format from the config's AST, the nearest site, and frontmatter", async () => {
    const codes = async (files: Record<string, string>) =>
      (await check(project(files))).map((finding) => `${finding.code} ${finding.file}`).sort();
    const doc = "Set {value} first.\n";
    expect(
      await codes({
        "docusaurus.config.js":
          "// markdown: { format: 'detect' }\nexport default { customFields: { format: 'md' } };\n",
        "docs/a.md": doc,
      }),
    ).toEqual(["RTC0301 docs/a.md"]);
    expect(
      await codes({
        "docusaurus.config.js": 'export default { "markdown": { "format": `detect` } };\n',
        "docs/a.md": doc,
      }),
    ).toEqual(["RTC0302 docs/a.md"]);
    expect(
      await codes({
        "docusaurus.config.js": "export default {};\n",
        "nested/docusaurus.config.js": "export default { markdown: { format: 'detect' } };\n",
        "nested/docs/a.md": doc,
        "docs/b.md": doc,
      }),
    ).toEqual(["RTC0301 docs/b.md", "RTC0302 nested/docs/a.md"]);
    expect(
      await codes({
        "docusaurus.config.js": "export default { markdown: { format: 'detect' } };\n",
        "docs/a.md": `---\nmdx:\n  format: mdx\n---\n${doc}`,
        "docs/b.mdx": `---\nmdx: { format: md }\n---\n${doc}`,
      }),
    ).toEqual(["RTC0301 docs/a.md", "RTC0302 docs/b.mdx"]);
    expect(
      await codes({
        "docusaurus.config.js":
          "const format = pick();\nexport default { markdown: { format } };\n",
        "docs/a.md": doc,
      }),
    ).toEqual(["RTC0301 docs/a.md"]);
  });

  it("reads react-markdown's plugin props, and not schemas or destructuring defaults", async () => {
    const findings = await check(
      project({
        "chat.tsx": `import ReactMarkdown from "react-markdown";\nimport remarkGfm from "remark-gfm";\nexport const C = ({ text }) => <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>;\n`,
        "schema.ts": `import { z } from "zod";\nexport const s = z.object({ remarkPlugins: z.array(z.any()).default([]) });\nexport function f({ remarkPlugins = [], rehypePlugins: list }) { return [remarkPlugins, list]; }\n`,
      }),
    );
    expect(findings.map((finding) => `${finding.code} ${finding.file}:${finding.line}`)).toEqual(
      expect.arrayContaining(["RTC0101 chat.tsx:3"]),
    );
    expect(findings.find((finding) => finding.code === "RTC0101")?.params).toMatchObject({
      host: "react-markdown",
    });
    expect(findings.some((finding) => finding.file === "schema.ts")).toBe(false);
  });

  it("parses with the project's math plugin, or the bundled one, so content doesn't escape inside math", async () => {
    const findings = await check(
      project({
        "render.ts": `import { remark } from "remark";\nimport remarkMath from "remark-math";\nexport const f = (md: string) => remark().use(remarkMath).process(md);\n`,
        "doc.md": "Sum $x_{i}$ and {y}.\n",
      }),
    );
    expect(findings.find((finding) => finding.code === "RTC0302")?.params).toMatchObject({
      count: 1,
    });
  });

  it("keeps parsing math after rewrite moved the project's chain to Comark", async () => {
    const findings = await check(
      project({
        "render.ts": `import math from "@comark/plugin-katex";\nimport { comarkOptions } from "remark-to-comark/setup";\nexport const options = comarkOptions({ plugins: [math()] });\n`,
        "doc.md": "Sum $x_{i}$ and {y}.\n",
      }),
    );
    expect(findings.find((finding) => finding.code === "RTC0302")?.params).toMatchObject({
      count: 1,
    });
  });

  it("loads ESM-only syntax plugins and plugins under paths with special URL characters", async () => {
    const pluginSource = `import { writeFileSync } from "node:fs";
export default function remarkMdc() {
  writeFileSync(new URL("./loaded.txt", import.meta.url), "local");
  return () => {};
}\n`;
    const makeRoot = (prefix: string, pkgJson: string) => {
      const root = mkdtempSync(join(tmpdir(), prefix));
      writeFileSync(join(root, ".git"), "fixture");
      for (const [path, text] of Object.entries({
        "package.json": `{"name":"app","type":"module"}`,
        "node_modules/remark-mdc/package.json": pkgJson,
        "node_modules/remark-mdc/index.mjs": pluginSource,
        "render.ts": `import { remark } from "remark";\nimport remarkMdc from "remark-mdc";\nexport const f = (md: string) => remark().use(remarkMdc).process(md);\n`,
        "doc.md": "Set {y}.\n",
      })) {
        mkdirSync(join(root, path, ".."), { recursive: true });
        writeFileSync(join(root, path), text);
      }
      return root;
    };

    // Control: plain directory with default export condition.
    const controlRoot = makeRoot(
      "remark-to-comark-ctrl-",
      JSON.stringify({
        name: "remark-mdc",
        type: "module",
        exports: { ".": { default: "./index.mjs" } },
      }),
    );
    await check(controlRoot);
    expect(existsSync(join(controlRoot, "node_modules/remark-mdc/loaded.txt"))).toBe(true);

    // ESM-only package with import-only export condition.
    const esmRoot = makeRoot(
      "remark-to-comark-esm-",
      JSON.stringify({
        name: "remark-mdc",
        type: "module",
        exports: { ".": { import: "./index.mjs" } },
      }),
    );
    await check(esmRoot);
    expect(existsSync(join(esmRoot, "node_modules/remark-mdc/loaded.txt"))).toBe(true);

    // Directory path containing `#` run under real Node ESM loader (must convert to file:// URL).
    const hashRoot = makeRoot(
      "remark-to-comark#hash-",
      JSON.stringify({
        name: "remark-mdc",
        type: "module",
        exports: { ".": { default: "./index.mjs" } },
      }),
    );
    const hashResult = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("../src/cli.ts", import.meta.url)), "content", "doc.md", "--write"],
      { cwd: hashRoot, encoding: "utf8" },
    );
    expect(hashResult.status).toBe(0);
    expect(existsSync(join(hashRoot, "node_modules/remark-mdc/loaded.txt"))).toBe(true);
  });
});
