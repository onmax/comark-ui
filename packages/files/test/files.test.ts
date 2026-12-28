import { readFileSync } from "node:fs";
import { createHtmlRenderer } from "@comark/html";
import shiki from "@comark/plugin-shiki";
import { parseMarkdown } from "comark";
import { describe, expect, it } from "vite-plus/test";
import files, { components } from "../src/html.ts";
import { css } from "../src/styles.ts";
import { createIcons, type IconCollection } from "comark-icon";

const render = (markdown: string) =>
  createHtmlRenderer({ plugins: [files()], components })(markdown);
const issues = async (markdown: string) =>
  (await parseMarkdown(markdown, { plugins: [files()] })).meta.issues;
// Without the inline styles and script, whose source mentions classes of its own.
const markup = async (markdown: string) =>
  (await render(markdown))
    .replace(/<style[^>]*>.*?<\/style><script>.*?<\/script>/s, "")
    .replace(/=""/g, "")
    .replace(/>\s+</g, "><")
    .replace(/\s+/g, " ");
const fixture = (name: string) =>
  readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8");

it("shares one Comark parser between calls of the plugin", () => {
  expect(files().markdownItPlugins).toEqual(files({ icons: {} }).markdownItPlugins);
});

it("highlights standalone preview fences with Shiki after files", async () => {
  const { nodes } = await parseMarkdown(
    "::files\n````md [a.md]\n```js\nconst example = 1\n```\n````\n::",
    { plugins: [files(), shiki()] },
  );
  const tree = JSON.stringify(nodes);
  expect(tree).toMatch(/"class":"cfs-prose".*"shiki.*"class":"cfs-source"/);
});

it("scopes HTML ID references to the preview and leaves external IDs alone", async () => {
  const output = await markup(
    [
      "::files",
      "```md [a.md]",
      '<details><summary aria-describedby="why outside" aria-labelledby="title">Why</summary><p id="why">Explanation</p><p id="title">Title</p></details>',
      "```",
      "::",
    ].join("\n"),
  );
  const why = /<p id="([^"]+-why)">/.exec(output)?.[1];
  const title = /<p id="([^"]+-title)">/.exec(output)?.[1];
  expect(why).toBeDefined();
  expect(title).toBeDefined();
  expect(output).toContain(`aria-describedby="${why} outside"`);
  expect(output).toContain(`aria-labelledby="${title}"`);
});

const small = [
  "::files",
  "```md [skills/review/SKILL.md] # the entry point",
  "# Review",
  "",
  "Read the **diff** first.",
  "```",
  "",
  "```ts [skills/review/run.ts]",
  "export const run = () => 1;",
  "```",
  "",
  "```json [package.json]",
  '{ "name": "x" }',
  "```",
  "::",
].join("\n");

const real = [
  '::files{title="Support reply" selected="references/action-drafts.md"}',
  "````md [SKILL.md]",
  fixture("SKILL.md").trimEnd(),
  "````",
  "",
  "````md [references/action-drafts.md] # what to draft",
  fixture("action-drafts.md").trimEnd(),
  "````",
  "",
  "````md [evidence/references/support-replies.md]",
  fixture("support-replies.md").trimEnd(),
  "````",
  "::",
].join("\n");

describe("comark-files", () => {
  it("marks the browser data-wide, leaves inline margins to typeset, and lets the page surface run through it", async () => {
    const html = await markup(small);
    expect(html).toMatch(/<div class="cfs" id="[^"]+" data-comark-frame data-wide>/);
    const root = css.match(/\.cfs\{[^}]*\}/)?.[0];
    expect(root).toContain("margin-block:1.5rem");
    expect(root).not.toMatch(/margin(-inline)?:/);
    expect(root).not.toContain("background:");
    expect(root).not.toContain("overflow:hidden");
    expect(css.match(/\.cfs-panel\{[^}]*\}/)?.[0]).not.toContain("background:");
    expect(css.match(/\.cfs-heading\{[^}]*\}/)?.[0]).not.toContain("flex:1");
    expect(css).not.toContain("34rem");
  });

  it("builds the tree from the paths, folders first, and one panel per file", async () => {
    const html = await markup(small);
    expect(html).toContain('<div class="cfs"');
    expect(html).toMatch(/<nav class="cfs-tree"[^>]*aria-label="Files">/);
    // A folder holding one folder reads as one row.
    expect(html).toContain("skills/review");
    expect(html.match(/<section class="cfs-panel"/g)).toHaveLength(3);
    expect(html.match(/<a class="cfs-row"/g)).toHaveLength(3);
    expect(html.indexOf("cfs-row")).toBeLessThan(html.indexOf("package.json"));
  });

  it("marks the parts of the shared tree-and-pane shell", async () => {
    const html = await markup(small);
    expect(html).toContain('<div class="cfs-body" data-browser="page">');
    const panels = [
      ...html.matchAll(
        /<section class="cfs-panel" id="([^"]+)"[^>]* data-panel data-path="([^"]+)"/g,
      ),
    ];
    expect(panels.map(([, , path]) => path)).toEqual([
      "skills/review/SKILL.md",
      "skills/review/run.ts",
      "package.json",
    ]);
    for (const [, id] of panels)
      expect(html).toMatch(new RegExp(`<a class="cfs-row" href="#${id}" data-file=`));
  });

  it("shows the first file, and the one `selected` names", async () => {
    const first = await markup(small);
    expect(first.match(/ data-inactive/g)).toHaveLength(2);
    expect(first).toMatch(/<section class="cfs-panel" id="[^"]+-file-1" data-markdown data-panel /);
    const chosen = await markup(small.replace("::files", '::files{selected="package.json"}'));
    expect(chosen).toMatch(/<section class="cfs-panel" id="[^"]+-file-3" data-panel /);
    expect(chosen).toMatch(/<section class="cfs-panel"[^>]*id="[^"]+-file-1"[^>]* data-inactive/);
  });

  it("renders a Markdown file as prose with its source behind it, and other files as code", async () => {
    const html = await markup(small);
    expect(html).toContain('<div class="cfs-prose">');
    expect(html).toContain("<h1");
    expect(html).toContain("<strong>diff</strong>");
    expect(html).toContain("cfs-view");
    expect(html).toContain("Preview");
    expect(html).toContain("Source");
    // The code of the others is the page's highlighter's, with no prose and no switch.
    const code = html.split("<section").slice(2).join("");
    expect(code).not.toContain("cfs-prose");
    expect(html.match(/class="cfs-views"/g)).toHaveLength(1);
  });

  it("keeps a file's lines as written inside the nested elements", async () => {
    const html = await render(small);
    expect(html).toContain("# Review\n\nRead the **diff** first.</code>");
  });

  it("keeps a note beside the file's name", async () => {
    const html = await markup(small);
    expect(html).toContain('<span class="cfs-note">the entry point</span>');
    expect(html).not.toContain("# the entry point");
  });

  it("splits frontmatter off the prose", async () => {
    const html = await markup(
      ["::files", "```md [a.md]", "---", "name: a", "---", "", "# A", "```", "::"].join("\n"),
    );
    expect(html).toContain('<div class="cfs-front"');
    expect(html).toContain("name: a");
  });

  it("keeps placeholders, blockquotes and frontmatter of real skill files, inside a four-backtick fence", async () => {
    const html = await markup(real);
    expect(html.match(/<section class="cfs-panel"/g)).toHaveLength(3);
    expect(await issues(real)).toEqual([]);
    expect(html).toContain("<h1");
    expect(html).toContain("<blockquote");
    // `{name}` is text, not attributes Comark dropped.
    for (const placeholder of fixture("support-replies.md")
      .match(/\{[a-z_]+\}/g)
      ?.slice(0, 3) ?? [])
      expect(html).toContain(placeholder);
    expect(html).toContain("Support reply");
    expect(html.match(/<div class="cfs"/g)).toHaveLength(1);
    // The default file is the one asked for.
    expect(html).toMatch(/<section class="cfs-panel" id="[^"]+-file-2" data-markdown data-panel /);
    expect(html).toContain('aria-current="page"');
  });

  it("makes the first run of the script and styles the only one", async () => {
    const html = await render(`${small}\n\n${small}`);
    expect(html.match(/<script>/g)).toHaveLength(1);
    expect(html.match(/<style data-comark-files>/g)).toHaveLength(1);
  });

  it("draws icons when a resolver is given", async () => {
    const collection: IconCollection = {
      prefix: "vscode-icons",
      icons: {
        "default-file": { body: "<path d='M0 0h1v1z'/>", width: 24, height: 24 },
        "default-folder-opened": { body: "<path d='M0 0h1v1z'/>", width: 24, height: 24 },
        "file-type-typescript": { body: "<path d='M0 0h2v2z'/>", width: 24, height: 24 },
      },
      width: 24,
      height: 24,
    } as IconCollection;
    const iconResolver = createIcons({ collections: { "vscode-icons": collection } });
    const html = await createHtmlRenderer({ plugins: [files({ iconResolver })], components })(
      small,
    );
    expect(html).toContain('class="ci"');
    expect(html).toContain("<style data-comark-icon>");
  });

  describe("issues", () => {
    it("reports a block with no path", async () => {
      expect(await issues("::files\n```ts\nx\n```\n::")).toEqual([
        expect.stringContaining("needs its path"),
      ]);
    });
    it("reports text between the files", async () => {
      expect(await issues("::files\nHello\n\n```ts [a.ts]\nx\n```\n::")).toEqual([
        expect.stringContaining("only code blocks go inside"),
      ]);
    });
    it("reports a duplicate path, an empty block and an unknown selected", async () => {
      expect(await issues("::files\n```ts [a.ts]\nx\n```\n\n```ts [a.ts]\ny\n```\n::")).toEqual([
        expect.stringContaining('two code blocks are titled "a.ts"'),
      ]);
      expect(await issues("::files\n::")).toEqual([expect.stringContaining("has no files")]);
      expect(await issues('::files{selected="b.ts"}\n```ts [a.ts]\nx\n```\n::')).toEqual([
        expect.stringContaining("none of the files"),
      ]);
    });
    it("reports an unknown prop", async () => {
      expect(await issues('::files{wide="1"}\n```ts [a.ts]\nx\n```\n::')).toEqual([
        expect.stringContaining("isn't a prop of `::files`"),
      ]);
    });
    it("ties each issue to a linter rule", async () => {
      const { meta } = await parseMarkdown("::files\n```ts\nx\n```\n::", { plugins: [files()] });
      expect(Object.values(meta.issueRules)).toEqual(["comark/files/missing-path"]);
    });
  });
});
