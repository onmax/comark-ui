import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHtmlRenderer } from "@comark/html";
import { parseMarkdown } from "comark";
import { describe, expect, it } from "vite-plus/test";
import include, { type IncludeOptions } from "../src/index.ts";

const files =
  (entries: Record<string, string>): IncludeOptions["read"] =>
  (path) =>
    entries[path];
const render = (markdown: string, options: IncludeOptions) =>
  createHtmlRenderer({ plugins: [include(options)] })(markdown);
const parse = (markdown: string, options: IncludeOptions) =>
  parseMarkdown(markdown, { plugins: [include(options)] });
const issues = async (markdown: string, options: IncludeOptions) =>
  (await parse(markdown, options)).meta.issues;

describe("comark-include", () => {
  it("pastes a Markdown partial without its frontmatter, and lists the files it read", async () => {
    const read = files({ "parts/setup.md": "---\ntitle: Setup\n---\n\n## Setup\n\nRun **it**.\n" });
    const markdown = '# Guide\n\n:include{src="./parts/setup.md"}\n\nDone.';
    expect(await render(markdown, { read })).toBe(
      '<h1 id="guide">Guide</h1>\n<h2 id="setup">Setup</h2>\n<p>Run <strong>it</strong>.</p>\n<p>Done.</p>',
    );
    const document = await parse(markdown, { read });
    expect(document.meta.includes).toEqual(["parts/setup.md"]);
    expect(document.meta.issues).toEqual([]);
  });

  it("resolves nested includes from the partial's folder, and /paths from the root", async () => {
    const read = files({
      "guide/parts/a.md": 'A\n\n:include{src="./deep/b.md"}',
      "guide/parts/deep/b.md": 'B\n\n:include{src="/shared/c.md"}',
      "shared/c.md": "C",
    });
    const document = await parse(':include{src="./parts/a.md"}', { read, base: "guide" });
    expect(await render(':include{src="./parts/a.md"}', { read, base: "guide" })).toBe(
      "<p>A</p>\n<p>B</p>\n<p>C</p>",
    );
    expect(document.meta.includes).toEqual([
      "guide/parts/a.md",
      "guide/parts/deep/b.md",
      "shared/c.md",
    ]);
  });

  it("keeps heading ids unique across partials, because it's one parse", async () => {
    const read = files({ "a.md": "## Usage", "b.md": "## Usage" });
    expect(await render(':include{src="a.md"}\n\n:include{src="b.md"}', { read })).toBe(
      '<h2 id="usage">Usage</h2>\n<h2 id="usage-1">Usage</h2>',
    );
  });

  it("fences code with the language from the extension, by lines or by region", async () => {
    const source = [
      "import { x } from 'x'",
      "",
      "export function start() {",
      "  // #region setup",
      "  const a = 1",
      "  // #region inner",
      "  const b = 2",
      "  // #endregion inner",
      "  // #endregion setup",
      "}",
    ].join("\n");
    const read = files({ "src/index.ts": source });
    const lines = await parse(':include{src="src/index.ts" lines="3:5"}', { read });
    expect(lines.nodes).toEqual([
      [
        "pre",
        { language: "ts" },
        [
          "code",
          { class: "language-ts" },
          "export function start() {\n  // #region setup\n  const a = 1",
        ],
      ],
    ]);
    expect(await render(':include{src="src/index.ts" region="setup"}', { read })).toBe(
      '<pre data-language="ts"><code class="language-ts">const a = 1\nconst b = 2</code></pre>',
    );
    expect(await render(':include{src="src/index.ts" lines="1:1" lang="js"}', { read })).toBe(
      `<pre data-language="js"><code class="language-js">import { x } from 'x'</code></pre>`,
    );
  });

  it("pastes a file with more lines than a function can take as arguments", async () => {
    const log = "x\n".repeat(150_000) + "end";
    const html = await render(':include{src="output.log"}\n\nAfter.', { read: () => log });
    expect(html).toBe(
      `<pre data-language="log"><code class="language-log">${log}</code></pre>\n<p>After.</p>`,
    );
  });

  it("fences a Markdown file with `code`, one backtick longer than its longest run", async () => {
    const read = files({ "example.md": "# Title\n\n````ts\nconst a = `b`\n````" });
    const document = await parse(':include{src="example.md" code}', { read });
    expect(document.nodes).toEqual([
      [
        "pre",
        { language: "md" },
        ["code", { class: "language-md" }, "# Title\n\n````ts\nconst a = `b`\n````"],
      ],
    ]);
  });

  it("leaves an include inside fenced code as it is, so docs can show the syntax", async () => {
    const read = files({ "a.md": "Pasted" });
    const html = await render('````md\n:include{src="a.md"}\n````', { read });
    expect(html).toContain('<code class="language-md">:include{src="a.md"}</code>');
    expect((await parse('```md\n:include{src="a.md"}\n```', { read })).meta.includes).toEqual([]);
  });

  it("finds fences in list items, blockquotes, and CRLF files, but not in indented code", async () => {
    const read = files({ "a.md": "Pasted" });
    for (const markdown of [
      '- ```md\n  :include{src="a.md"}\n  ```\n',
      '1. Step\n\n   - ```md\n     :include{src="a.md"}\n     ```',
      '> ```md\n> :include{src="a.md"}\n> ```',
      '```md\r\n:include{src="a.md"}\r\n```\r\n',
    ])
      expect(await render(markdown, { read }), markdown).toContain(':include{src="a.md"}</code>');
    expect(await render('    ~~~\n    text\n\n:include{src="a.md"}', { read })).toBe(
      "<pre><code>~~~\ntext</code></pre>\n<p>Pasted</p>",
    );
  });

  it("indents pasted lines like the include, so a partial stays in its list item", async () => {
    const read = files({ "step.md": "Run it:\n\n```sh\npnpm i\n```" });
    expect(await render('- One\n\n  :include{src="step.md"}\n- Two', { read })).toBe(
      '<ul>\n  <li>\n    <p>One</p>\n    <p>Run it:</p>\n    <pre data-language="sh"><code class="language-sh">pnpm i</code></pre>\n  </li>\n  <li>Two</li>\n</ul>',
    );
  });

  it("closes a block a partial leaves open at the end of the paste", async () => {
    const read = files({ "open.md": "::note\nInside" });
    const markdown = ':include{src="open.md"}\n\n## After';
    const document = await parse(markdown, { read });
    expect(document.nodes).toEqual([
      ["note", {}, "Inside"],
      ["h2", { id: "after" }, "After"],
    ]);
    expect(document.meta.issues).toEqual([
      'include "open.md": open.md leaves ::note open, so it was closed at the end of the include. Close it in the partial.',
    ]);
  });

  it("closes a `::$name` block too, since Comark allows `$` in block names", async () => {
    const document = await parse(':include{src="slot.md"}\n\nAfter', {
      read: files({ "slot.md": "::$slot\nInside" }),
    });
    // Comark's security pass drops an element whose tag starts with `$`, so what shows is that "After" stays outside.
    expect(document.nodes).toEqual([["p", {}, "After"]]);
    expect(document.meta.issues).toEqual([
      'include "slot.md": slot.md leaves ::$slot open, so it was closed at the end of the include. Close it in the partial.',
    ]);
  });

  it("counts `lines` from the top of a partial but never pastes its frontmatter", async () => {
    const read = files({ "a.md": "---\ntitle: A\n---\n# After\n\nText" });
    expect(await render(':include{src="a.md" lines="1:4"}', { read })).toBe(
      '<h1 id="after">After</h1>',
    );
    expect(await render(':include{src="a.md" lines="5:6"}', { read })).toBe("<p>Text</p>");
  });

  it("takes region markers only at the start of a line, after a comment opener", async () => {
    const source = ["# #region setup", 'end = "#endregion setup"', "# #endregion setup"].join("\n");
    expect(
      await render(':include{src="a.py" region="setup"}', { read: files({ "a.py": source }) }),
    ).toBe(
      '<pre data-language="py"><code class="language-py">end = "#endregion setup"</code></pre>',
    );
  });

  it("drops a failing include and names it with the fix", async () => {
    const read = files({
      "guide/a.md": ':include{src="./b.md"}',
      "guide/b.md": ':include{src="./a.md"}',
      "code.ts": "one\ntwo",
    });
    const options = { read, base: "guide" };
    const cases: [string, string][] = [
      [':include{lines="1:2"}', 'include: `src` is required, like :include{src="./part.md"}.'],
      [
        ':include{src="./x.md"}',
        'include "./x.md": file not found. It resolved to "guide/x.md" under the root; check the path or base.',
      ],
      [
        ':include{src="../../etc/passwd"}',
        'include "../../etc/passwd": the path leaves the root. Move the file under the root or widen `root`.',
      ],
      [
        ':include{src="https://example.com/a.md"}',
        'include "https://example.com/a.md": only local files can be included.',
      ],
      [
        ':include{src="./a.md"}',
        'include "./a.md": guide/a.md includes itself (guide/a.md -> guide/b.md -> guide/a.md). Remove one of the includes.',
      ],
      [
        ':include{src="/code.ts" lines="2-3"}',
        'include "/code.ts": lines="2-3" isn\'t a range; write lines="10:24", 1-based and inclusive.',
      ],
      [
        ':include{src="/code.ts" lines="2:3"}',
        'include "/code.ts": lines="2:3" runs past the end of code.ts, which has 2 lines. End the range at 2 or earlier.',
      ],
      [
        ':include{src="/code.ts" region="setup"}',
        'include "/code.ts": region "setup" isn\'t in code.ts. Mark it with #region setup and #endregion setup comments, or fix the name.',
      ],
      [
        ':include{src="/code.ts" lines="1:2" region="setup"}',
        'include "/code.ts": use `lines` or `region`, not both.',
      ],
      [
        'See :include{src="/code.ts"} here.',
        'include "/code.ts" isn\'t on its own line, so it was dropped. Put it on a line of its own with nothing else.',
      ],
      [
        ':include{src="/code.ts" typo="x"}',
        'include "/code.ts": `typo` isn\'t an include option; use src, lines, region, code, or lang.',
      ],
    ];
    for (const [markdown, issue] of cases) {
      expect(await issues(markdown, options), markdown).toEqual([issue]);
      expect(await render(markdown, options), markdown).not.toMatch(/include|<pre/);
    }
  });

  it("reports the depth limit, an unclosed region, a reader that throws, and `::include`", async () => {
    const chain = files({
      "1.md": ':include{src="2.md"}',
      "2.md": ':include{src="3.md"}',
      "3.md": "3",
    });
    expect(await issues(':include{src="1.md"}', { read: chain, depth: 2 })).toEqual([
      'include "3.md": includes nest more than 2 deep (1.md -> 2.md -> 3.md). Flatten them or raise `depth`.',
    ]);
    const unclosed = files({ "a.ts": "// #region setup\nconst a = 1" });
    expect(await issues(':include{src="a.ts" region="setup"}', { read: unclosed })).toEqual([
      'include "a.ts": region "setup" in a.ts never ends. Add a #endregion setup comment after it.',
    ]);
    const read = () => {
      throw new Error("EACCES: permission denied");
    };
    expect(await issues(':include{src="a.md"}', { read })).toEqual([
      'include "a.md": reading "a.md" failed: EACCES: permission denied. Check the file or the `read` option.',
    ]);
    const block = await parse('::include{src="a.md"}\n\nKept', { read: files({}) });
    expect(await render('::include{src="a.md"}\n\nKept', { read: files({}) })).toBe("Kept");
    expect(block.meta.issues).toEqual([
      'include "a.md": `::include` takes in the rest of the document. Write it with one colon, :include{src="a.md"}, alone on its own line.',
    ]);
  });

  it("names each issue's rule in meta.issueRules", async () => {
    const read = files({ "loop.md": ':include{src="loop.md"}', "deploy.sh": "pnpm build" });
    const { meta } = await parse(
      [
        ':include{path="ducks.md"}',
        ':include{src="ducks.md"}',
        ':include{src="deploy.sh" line="1:1"}',
        ':include{src="../ducks.md"}',
        ':include{src="loop.md"}',
        ':include{src="deploy.sh" region="ship"}',
      ].join("\n\n"),
      { read, base: "../.." },
    );
    expect(meta.issues.map((issue) => meta.issueRules[issue])).toEqual([
      "comark/include/path-outside-root",
      "comark/include/missing-src",
      "comark/include/file-not-found",
      "comark/include/unknown-option",
      "comark/include/path-outside-root",
      "comark/include/include-cycle",
      "comark/include/missing-region",
    ]);
  });

  it("reads from disk under `root` by default", async () => {
    const root = fileURLToPath(new URL("fixtures", import.meta.url));
    const document = await parse(':include{src="/setup.md"}', { root });
    expect(document.meta).toEqual({
      includes: ["setup.md", "parts/note.md"],
      issues: [],
      issueRules: {},
    });
    expect(await render(':include{src="/setup.md"}\n\n:include{src="missing.md"}', { root })).toBe(
      '<h2 id="install">Install</h2>\n<p>Run the installer.</p>\n<p>A note from <strong>disk</strong>.</p>',
    );
  });

  it("refuses a symlink under `root` that leads out of it", async (context) => {
    const folder = mkdtempSync(join(tmpdir(), "comark-include-"));
    try {
      mkdirSync(join(folder, "root/docs"), { recursive: true });
      mkdirSync(join(folder, "out"));
      writeFileSync(join(folder, "out/secret.txt"), "SECRET");
      writeFileSync(join(folder, "root/docs/inside.md"), "Inside");
      try {
        symlinkSync(join(folder, "out"), join(folder, "root/link"), "dir");
        symlinkSync(join(folder, "root/docs"), join(folder, "root/docs-link"), "dir");
      } catch {
        context.skip("this platform can't create symlinks");
      }
      const root = join(folder, "root");
      const markdown = ':include{src="/link/secret.txt"}\n\n:include{src="/docs-link/inside.md"}';
      expect(await render(markdown, { root })).toBe("<p>Inside</p>");
      expect(await issues(markdown, { root })).toEqual([
        'include "/link/secret.txt": the path leaves the root. Move the file under the root or widen `root`.',
      ]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  describe("reads", () => {
    // A reader the test controls: it records each call and answers only when told to.
    const controlled = (entries: Record<string, string | Error | undefined>) => {
      const calls: string[] = [];
      const pending = new Map<string, () => void>();
      let running = 0;
      let peak = 0;
      const read: IncludeOptions["read"] = (path) => {
        calls.push(path);
        peak = Math.max(peak, ++running);
        return new Promise((resolve, reject) =>
          pending.set(path, () => {
            running--;
            pending.delete(path);
            const entry = entries[path];
            if (entry instanceof Error) reject(entry);
            else resolve(entry);
          }),
        );
      };
      // Everything that can run without an answer has run once the event loop turns.
      const settle = () => new Promise((resolve) => setImmediate(resolve));
      return { calls, pending, read, settle, peak: () => peak };
    };

    it("reads each file once per parse, whatever its spelling or how many times it's quoted", async () => {
      const { calls, pending, read, settle } = controlled({ "a/b.ts": "one\ntwo\nthree" });
      const markdown = [
        ':include{src="a/b.ts" lines="1:1"}',
        ':include{src="./a/b.ts" lines="2:2"}',
        ':include{src="a\\b.ts" lines="3:3"}',
        ':include{src="/a/b.ts" lines="1:3"}',
      ].join("\n\n");
      const done = parse(markdown, { read });
      await settle();
      expect([...pending.keys()]).toEqual(["a/b.ts"]);
      pending.get("a/b.ts")?.();
      const { meta } = await done;
      expect(calls).toEqual(["a/b.ts"]);
      expect(meta.includes).toEqual(["a/b.ts"]);
      expect(meta.issues).toEqual([]);
      // A second parse reads again, since the file may have changed.
      const again = parse(markdown, { read });
      await settle();
      pending.get("a/b.ts")?.();
      await again;
      expect(calls).toEqual(["a/b.ts", "a/b.ts"]);
    });

    it("starts distinct files together, up to eight at a time, and pastes them in document order", async () => {
      const entries = Object.fromEntries(
        Array.from({ length: 20 }, (_, index) => [`p${index}.md`, `Part ${index}`]),
      );
      const { calls, pending, read, settle, peak } = controlled(entries);
      const markdown = Object.keys(entries)
        .map((path) => `:include{src="${path}"}`)
        .join("\n\n");
      const done = render(markdown, { read });
      await settle();
      expect(calls).toHaveLength(8);
      // Answering the last one first doesn't change the order they're pasted in.
      for (let guard = 0; pending.size && guard < 100; guard++) {
        pending.get([...pending.keys()].at(-1) ?? "")?.();
        await settle();
      }
      expect(await done).toBe(
        Array.from({ length: 20 }, (_, index) => `<p>Part ${index}</p>`).join("\n"),
      );
      expect(calls).toHaveLength(20);
      expect(peak()).toBe(8);
    });

    it("keeps issues, files, and output in document order when reads finish out of order", async () => {
      const { calls, pending, read, settle } = controlled({
        "a.md": 'A\n\n:include{src="c.md"}\n\n:include{src="gone.md"}',
        "b.md": new Error("EACCES: denied"),
        "c.md": 'C\n\n:include{src="a.md"}',
        "d.ts": "const d = 1",
        "gone.md": undefined,
      });
      const markdown = [
        ':include{src="a.md"}',
        ':include{src="b.md"}',
        ':include{src="d.ts" lines="1:9"}',
        ':include{src="a.md" lines="x"}',
        ':include{src="c.md"}',
      ].join("\n\n");
      const done = parse(markdown, { read });
      for (let guard = 0; guard < 100; guard++) {
        await settle();
        const last = [...pending.keys()].at(-1);
        if (!last) break;
        pending.get(last)?.();
      }
      const { meta } = await done;
      // Each file is read once, however many includes reach it.
      expect([...calls].sort()).toEqual(["a.md", "b.md", "c.md", "d.ts", "gone.md"]);
      expect(meta.includes).toEqual(["a.md", "c.md", "gone.md", "b.md", "d.ts"]);
      const missing =
        'include "gone.md": file not found. It resolved to "gone.md" under the root; check the path or base.';
      expect(meta.issues).toEqual([
        'include "a.md": a.md includes itself (a.md -> c.md -> a.md). Remove one of the includes.',
        missing,
        'include "b.md": reading "b.md" failed: EACCES: denied. Check the file or the `read` option.',
        'include "d.ts": lines="1:9" runs past the end of d.ts, which has 1 lines. End the range at 1 or earlier.',
        'include "a.md": lines="x" isn\'t a range; write lines="10:24", 1-based and inclusive.',
        'include "c.md": c.md includes itself (c.md -> a.md -> c.md). Remove one of the includes.',
        missing,
      ]);
    });

    it("doesn't read a file whose include is invalid, cyclic, or too deep", async () => {
      const { calls, pending, read, settle } = controlled({
        "a.md": ':include{src="a.md"}',
        "b.md": "B",
      });
      const done = parse(
        [
          ':include{src="a.md"}',
          ':include{src="b.md" lines="1:1" region="x"}',
          ':include{src="https://x.test/b.md"}',
          ':include{src="../b.md"}',
        ].join("\n\n"),
        { read },
      );
      await settle();
      pending.get("a.md")?.();
      await done;
      expect(calls).toEqual(["a.md"]);
    });
  });
});
