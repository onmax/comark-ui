import { renderHtmlFromDocument } from "@comark/html";
import { parseMarkdown } from "comark";
import shiki from "@comark/plugin-shiki";
import { describe, expect, it } from "vite-plus/test";
import diffPlugin, { components } from "../src/html.ts";

async function run(markdown: string, highlight = false) {
  const document = await parseMarkdown(markdown, {
    plugins: highlight ? [diffPlugin(), shiki()] : [diffPlugin()],
  });
  const html = await renderHtmlFromDocument(document, { components });
  return {
    issues: document.meta.issues,
    html: html.replace(/<style data-comark-diff>.*?<\/style>/s, ""),
  };
}

const fence = "```";
const diff = (before: string, after: string, props = "", lang = "ts [src/a.ts]") =>
  `::diff${props}\n${fence}${lang}\n${before}\n${fence}\n${fence}${lang.split(" ")[0]}\n${after}\n${fence}\n::\n`;
const suggestion = diff(
  "const gap = 8\n\nhistory.back()",
  "const gap = 8\n\nif (opened) history.back()",
  '{line=12 label="Suggested change"}',
);
// Each row's class, its two line numbers, and its code without tags.
const rows = (html: string) =>
  [...html.matchAll(/<tr class="cd-(\w+)"(?: data-highlight)?>(.*?)<\/tr>/g)].map(
    ([, kind, cells]) => {
      const numbers = [...cells!.matchAll(/<td class="cd-num"(?: data-line="(\d+)")?>/g)].map(
        ([, n]) => n ?? "",
      );
      const code = /<td class="cd-line">(.*)<\/td>/.exec(cells!)![1]!.replaceAll(/<[^>]+>/g, "");
      return [kind, ...numbers, code].join(" ");
    },
  );

describe("::diff", () => {
  it("renders a suggested change with its file, counts, and line numbers", async () => {
    for (const highlight of [false, true]) {
      const { issues, html } = await run(suggestion, highlight);
      expect(issues).toEqual([]);
      expect(html).toContain(
        '<figure class="cd" data-comark-frame data-not-typeset><figcaption><svg class="cd-icon"',
      );
      expect(html).toContain(
        '<span class="cd-heading"><span class="cd-label">Suggested change</span><span class="cd-file">src/a.ts</span></span><span class="cd-counts"><span class="cd-added">+1</span> <span class="cd-removed">−1</span></span></figcaption>',
      );
      expect(html).toContain('role="region" aria-label="Code changes in src/a.ts"><table');
      expect(rows(html)).toEqual([
        "same 12 12 const gap = 8",
        "same 13 13 ",
        "del 14  history.back()",
        "add  14 if (opened) history.back()",
      ]);
    }
  });

  it("keeps Shiki's colors and class, and marks the changed words inside its tokens", async () => {
    const { html } = await run(suggestion, true);
    expect(html).toMatch(/<table class="cd-code shiki [^"]*">/);
    expect(html).toMatch(/<td class="cd-line"><span style="color:[^"]+"><ins>if<\/ins><\/span>/);
    expect(html).not.toContain("<del>");
    // Nothing between the tags, so `white-space: pre` shows the line as written.
    expect(html).not.toMatch(/<(?:ins|del)>\s*\n/);
  });

  it("switches Shiki's colors to the dark theme with the page, without typeset", async () => {
    const document = await parseMarkdown(suggestion, { plugins: [diffPlugin(), shiki()] });
    const html = await renderHtmlFromDocument(document, { components });
    expect(html).toContain("--shiki-dark:");
    expect(/<style data-comark-diff>(.*?)<\/style>/s.exec(html)?.[1]).toContain(
      '.shiki:where(.dark *) span[style*="--shiki-dark:"]{color:var(--shiki-dark)!important}',
    );
  });

  it("marks the words that changed in plain code, and leaves lines that share little whole", async () => {
    const { html } = await run(
      diff("const gap = 8\nconsole.log(a)", "const gap = 12\nreturn fetch(url)"),
    );
    expect(html).toContain('<td class="cd-line">const gap = <del>8</del></td>');
    expect(html).toContain('<td class="cd-line">const gap = <ins>12</ins></td>');
    expect(html).toContain('<td class="cd-line">console.log(a)</td>');
    expect(html).toContain('<td class="cd-line">return fetch(url)</td>');
    // Removed lines come before added ones, and without `line` there are no numbers.
    expect(rows(html)).toEqual([
      "del const gap = 8",
      "del console.log(a)",
      "add const gap = 12",
      "add return fetch(url)",
    ]);
  });

  it("falls back to whole lines after spending the word budget across separate changes", async () => {
    // Every other word changes, so matching the words of 40 such lines costs more than the budget.
    const line = (side: string, i: number) =>
      `${side}${i} ` + Array.from({ length: 300 }, (_, j) => `shared ${side}${j}`).join(" ");
    const block = (side: string) =>
      Array.from({ length: 40 }, (_, i) => `${line(side, i)}\nanchor ${i}`).join("\n");
    const before = block("b");
    const after = block("a");
    const { issues, html } = await run(diff(before, after));
    expect(issues).toEqual([]);
    expect(html).toContain('<td class="cd-line"><del>b0</del> shared <del>b0</del> shared ');
    expect(html).toContain('<td class="cd-line"><ins>a0</ins> shared <ins>a0</ins> shared ');
    expect(html).toContain(`<td class="cd-line">${line("b", 39)}</td>`);
    expect(html).toContain(`<td class="cd-line">${line("a", 39)}</td>`);
    const rendered = rows(html);
    expect(rendered).toHaveLength(120);
    expect(
      rendered
        .filter((row) => !row.startsWith("add "))
        .map((row) => row.slice(row.indexOf(" ") + 1))
        .join("\n"),
    ).toBe(before);
    expect(
      rendered
        .filter((row) => !row.startsWith("del "))
        .map((row) => row.slice(row.indexOf(" ") + 1))
        .join("\n"),
    ).toBe(after);
  });

  it("trims common words so a small edit in a long line still gets word marks", async () => {
    const prefix = "leading ".repeat(600);
    const suffix = " trailing".repeat(600);
    const { issues, html } = await run(diff(`${prefix}before${suffix}`, `${prefix}after${suffix}`));
    expect(issues).toEqual([]);
    expect(html).toContain(`<td class="cd-line">${prefix}<del>before</del>${suffix}</td>`);
    expect(html).toContain(`<td class="cd-line">${prefix}<ins>after</ins>${suffix}</td>`);
  });

  it("trims common lines before matching and keeps their line numbers", async () => {
    const prefix = Array.from({ length: 1100 }, (_, i) => `prefix ${i}`).join("\n");
    const suffix = Array.from({ length: 1100 }, (_, i) => `suffix ${i}`).join("\n");
    const { issues, html } = await run(
      diff(`${prefix}\nbefore\n${suffix}`, `${prefix}\nafter\n${suffix}`, "{line=10}"),
    );
    expect(issues).toHaveLength(2);
    expect(issues.every((issue) => issue.includes("at most 200"))).toBe(true);
    const rendered = rows(html);
    expect(rendered).toHaveLength(2202);
    expect(rendered[0]).toBe("same 10 10 prefix 0");
    expect(rendered.slice(1100, 1103)).toEqual([
      "del 1110  before",
      "add  1110 after",
      "same 1111 1111 suffix 0",
    ]);
    expect(rendered.at(-1)).toBe("same 2210 2210 suffix 1099");
  });

  it("reports no change even when identical blocks exceed the old line-matching limit", async () => {
    const same = Array.from({ length: 2100 }, (_, i) => `line ${i}`).join("\n");
    const { issues, html } = await run(diff(same, same));
    expect(issues).toHaveLength(3);
    expect(issues.at(-1)).toContain("before and after are the same");
    expect(rows(html)).toHaveLength(2100);
    expect(rows(html).every((row) => row.startsWith("same "))).toBe(true);
  });

  it("matches small edits across a file of 2,500 lines, and marks their words", async () => {
    const before = Array.from({ length: 2500 }, (_, i) => `const value${i} = old(${i})`);
    const edits = new Set([0, 3, 1250, 1251, 2000, 2499]);
    const after = before.map((line, i) => (edits.has(i) ? line.replace("old", "next") : line));
    const { html } = await run(diff(before.join("\n"), after.join("\n")));
    expect(rows(html).filter((row) => row.startsWith("same "))).toHaveLength(2494);
    expect(html.match(/<del>old<\/del>/g)).toHaveLength(6);
    expect(html.match(/<ins>next<\/ins>/g)).toHaveLength(6);
  });

  it("keeps both sides complete when line matching exceeds the budget", async () => {
    const before = Array.from({ length: 2100 }, (_, i) => `before ${i}`);
    const after = Array.from({ length: 2100 }, (_, i) => `after ${i}`);
    const { issues, html } = await run(diff(before.join("\n"), after.join("\n")));
    expect(issues).toHaveLength(2);
    expect(rows(html)).toEqual([
      ...before.map((line) => `del ${line}`),
      ...after.map((line) => `add ${line}`),
    ]);
    expect(html).not.toMatch(/<(?:del|ins)>/);
  });

  it("renders a change with more rows than a function can take as arguments", async () => {
    const count = 66_000;
    const { html, issues } = await run(
      diff("a\n".repeat(count).trimEnd(), "b\n".repeat(count).trimEnd()),
    );
    expect(issues).toHaveLength(2);
    expect(html).toContain(`<span class="cd-removed">−${count}</span>`);
    expect(html).toContain(`<span class="cd-added">+${count}</span>`);
  });

  it("keeps repeated context and insertions at either end in order", async () => {
    for (const [before, after, expected] of [
      ["repeat\nrepeat", "new\nrepeat\nrepeat", ["add new", "same repeat", "same repeat"]],
      ["repeat\nrepeat", "repeat\nrepeat\nnew", ["same repeat", "same repeat", "add new"]],
      [
        "repeat\nold\nrepeat\nrepeat",
        "repeat\nnew\nrepeat",
        ["same repeat", "del old", "del repeat", "add new", "same repeat"],
      ],
    ] as const) {
      expect(rows((await run(diff(before, after))).html)).toEqual(expected);
    }
  });

  it("resolves render-time bindings afresh with Shiki in either plugin order", async () => {
    for (const plugins of [
      [diffPlugin(), shiki()],
      [shiki(), diffPlugin()],
    ]) {
      const document = await parseMarkdown(
        diff(
          "const value = 1",
          "const value = 2",
          '{:file="data.file" :line="data.line" :label="data.label"}',
          "ts",
        ),
        { plugins },
      );
      expect(document.meta.issues).toEqual([]);
      for (const line of [3, 20]) {
        const html = await renderHtmlFromDocument(document, {
          components,
          data: { file: `file-${line}.ts`, line, label: `Change ${line}` },
        });
        expect(html).toContain(`<span class="cd-file">file-${line}.ts</span>`);
        expect(html).toContain(`<span class="cd-label">Change ${line}</span>`);
        expect(html).toContain(`data-line="${line}"`);
        expect(html).toMatch(/<span style="color:[^"]+"> <del>1<\/del><\/span>/);
        expect(html).toMatch(/<span style="color:[^"]+"> <ins>2<\/ins><\/span>/);
        expect(html).not.toContain("<del><del>");
      }
    }
  });

  it("shows an empty block as a file added or deleted", async () => {
    for (const highlight of [false, true]) {
      const added = await run(diff("", "export const a = 1", "{line=1}"), highlight);
      expect(added.issues).toEqual([]);
      expect(rows(added.html)).toEqual(["add  1 export const a = 1"]);
      expect(added.html).toContain(
        '<span class="cd-added">+1</span> <span class="cd-removed">−0</span>',
      );
      const deleted = await run(diff("a()\nb()", "", "{line=4}"), highlight);
      expect(deleted.issues).toEqual([]);
      expect(rows(deleted.html)).toEqual(["del 4  a()", "del 5  b()"]);
    }
  });

  it("never cuts inside an emoji, an accented letter, or a character reference", async () => {
    for (const highlight of [false, true]) {
      const { html } = await run(diff("😀 a\ne\u0301 b", "😃 a\ne\u0302 b"), highlight);
      expect(html).toContain("<del>😀</del>");
      expect(html).toContain("<ins>😃</ins>");
      expect(html).toContain("<del>e\u0301</del>");
      expect(html).toContain("<ins>e\u0302</ins>");
      // No half of a surrogate pair, and no accent without its letter.
      expect(html).not.toMatch(
        /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/,
      );
      expect(html).not.toMatch(/<(?:del|ins)>\p{M}/u);
    }
    // Comark prints `&lt;` as a reference, so it changes whole.
    const { html } = await run(diff("x &lt; limit", "x &gt; limit"));
    expect(html).toContain('<td class="cd-line">x <del>&lt;</del> limit</td>');
    expect(html).toContain('<td class="cd-line">x <ins>&gt;</ins> limit</td>');
  });

  it("ignores the empty line a final newline leaves, and keeps a blank line before it", async () => {
    for (const highlight of [false, true]) {
      const same = await run(diff("a\n", "a"), highlight);
      expect(same.issues).toEqual([
        'diff "src/a.ts": before and after are the same, so there\'s no change to show. Edit the after block, or remove the diff.',
      ]);
      expect(rows(same.html)).toEqual(["same a"]);
      const { issues, html } = await run(diff("a\nb\n", "a\nc"), highlight);
      expect(issues).toEqual([]);
      expect(rows(html)).toEqual(["same a", "del b", "add c"]);
      expect(html).toContain('<span class="cd-added">+1</span> <span class="cd-removed">−1</span>');
      expect(rows((await run(diff("a\n\n", "a"), highlight)).html)).toEqual(["same a", "del "]);
    }
  });

  it("keeps the lines each block highlights", async () => {
    for (const highlight of [false, true]) {
      const { issues, html } = await run(
        `::diff\n${fence}ts [a.ts] {2}\na\nb\nc\n${fence}\n${fence}ts {3}\na\nB\nc\n${fence}\n::`,
        highlight,
      );
      expect(issues).toEqual([]);
      const kinds = [...html.matchAll(/<tr class="cd-(\w+)"( data-highlight)?>/g)].map(
        ([, kind, lit]) => `${kind}${lit ? " highlighted" : ""}`,
      );
      expect(kinds).toEqual(["same", "del highlighted", "add", "same highlighted"]);
    }
  });

  it("takes the file from the prop first, and escapes it and the code", async () => {
    const { issues, html } = await run(
      diff('const a = "<b>"', 'const a = "<i>"', ' {file="<x>.ts" label="A & B"}', "ts"),
    );
    expect(issues).toEqual([]);
    expect(html).toContain(
      '<span class="cd-label">A &amp; B</span><span class="cd-file">&lt;x&gt;.ts</span>',
    );
    expect(html).toContain('const a = "&lt;<del>b</del>&gt;"');
    expect(html).toContain('const a = "&lt;<ins>i</ins>&gt;"');
    expect(html).not.toMatch(/<[bix]>/);
  });

  it("names the diff in its messages and says how to fix them", async () => {
    const one = await run(`::diff\n${fence}ts\na\n${fence}\n::`);
    expect(one.issues).toEqual([
      "diff: needs exactly two code blocks, before and after (got 1). Add the missing one; leave it empty for a file that's added or deleted.",
      `diff: name the file in the first block (${fence}ts [src/a.ts]) or with file="src/a.ts".`,
    ]);
    const extra = await run(
      `::diff\n${fence}ts [src/a.ts]\na\n${fence}\nWhy it changed\n${fence}ts [src/b.ts]\nb\n${fence}\n${fence}js\nc\n${fence}\n::`,
    );
    expect(extra.issues).toEqual([
      'diff "src/a.ts": only two code blocks can go inside a diff (found text). Put explanations above or below it.',
      'diff "src/a.ts": needs exactly two code blocks, before and after (got 3). Put the rest in another diff.',
      'diff "src/a.ts": the before block names "src/a.ts" and the after block "src/b.ts". A diff shows one file; split the other into its own diff.',
    ]);
    const languages = await run(
      `::diff\n${fence}ts [a.ts]\na\n${fence}\n${fence}js\nb\n${fence}\n::`,
    );
    expect(languages.issues).toEqual([
      `diff "a.ts": the before block is "ts" and the after block is "js". Give both the same language, like ${fence}ts.`,
    ]);
    const none = await run(`::diff\n${fence}ts [a.ts]\na\n${fence}\n${fence}\nb\n${fence}\n::`);
    expect(none.issues).toEqual([
      `diff "a.ts": the before block is "ts" and the after block has no language. Give both the same language, like ${fence}ts.`,
    ]);
  });

  it("reports a diff with nothing to show, a bad line, and too many lines", async () => {
    const same = await run(diff("a\nb", "a\nb", "{line=0}"));
    expect(same.issues).toEqual([
      'diff "src/a.ts": `line` must be the file\'s line number for the first line, a whole number from 1 (got "0").',
      'diff "src/a.ts": before and after are the same, so there\'s no change to show. Edit the after block, or remove the diff.',
    ]);
    expect((await run(diff("a", "b", "{line=1.5}"))).issues).toEqual([
      'diff "src/a.ts": `line` must be the file\'s line number for the first line, a whole number from 1 (got "1.5").',
    ]);
    const long = Array.from({ length: 201 }, (_, i) => `line ${i}`).join("\n");
    const { issues, html } = await run(diff(long, `${long}\nmore`));
    expect(issues).toEqual([
      'diff "src/a.ts": the before block has 201 lines. Keep only the lines around the change, at most 200.',
      'diff "src/a.ts": the after block has 202 lines. Keep only the lines around the change, at most 200.',
    ]);
    // Still rendered: rendering never throws or drops the block.
    expect(rows(html).at(-1)).toBe("add more");
  });

  it("reports unknown props, and checks a diff wherever it sits", async () => {
    const { issues } = await run(
      `${diff("a", "b", ' {title="Fix" start=3}')}\n::note\n${diff("a", "a", "", "ts [b.ts]").replaceAll("::", ":::")}\n::`,
    );
    expect(issues).toEqual([
      'diff "src/a.ts": `title` isn\'t a prop of `::diff`. Did you mean `label`? Valid props: file, line, label.',
      'diff "src/a.ts": `start` isn\'t a prop of `::diff`. Did you mean `line`? Valid props: file, line, label.',
      'diff "b.ts": before and after are the same, so there\'s no change to show. Edit the after block, or remove the diff.',
    ]);
  });

  it("reports a `file` bound to data that's missing once, not also as a diff with no file", async () => {
    const { issues } = await run(diff("a", "b", '{:file="frontmatter.path"}', "ts"));
    expect(issues).toEqual([
      "diff: `:file` points at frontmatter.path, which is undefined. Fix the path or set `file` directly.",
    ]);
  });

  it("reports a prop it can't read, and one bound to data that's missing", async () => {
    const { issues, html } = await run(diff("a", "b", '{label :line="page.line"}'));
    expect(issues).toEqual([
      'diff "src/a.ts": `label`: it has no value. Write one after it.',
      'diff "src/a.ts": `:line` points at page.line, which is undefined. Fix the path or set `line` directly.',
    ]);
    expect(html).not.toContain("cd-label");
    const document = await parseMarkdown(diff("a", "b", "{label}"), { plugins: [diffPlugin()] });
    expect(Object.values(document.meta.issueRules)).toEqual(["comark/diff/invalid-prop"]);
  });

  it("tells diffs of the same file apart by position", async () => {
    const { issues } = await run(
      `${diff("a", "a")}\n${diff("b", "c")}\n${diff("d", "d", "", "ts [b.ts]")}`,
    );
    expect(issues).toEqual([
      'diff 1 ("src/a.ts"): before and after are the same, so there\'s no change to show. Edit the after block, or remove the diff.',
      'diff "b.ts": before and after are the same, so there\'s no change to show. Edit the after block, or remove the diff.',
    ]);
  });

  it("names each issue's rule for the linter", async () => {
    const document = await parseMarkdown(
      `${diff("a", "b", ' {title="Fix"}')}\n::diff{file="b.ts"}\n${fence}diff\n-a\n+b\n${fence}\n::\n`,
      { plugins: [diffPlugin()] },
    );
    expect(document.meta.issues).toEqual([
      'diff "src/a.ts": `title` isn\'t a prop of `::diff`. Did you mean `label`? Valid props: file, line, label.',
      'diff "b.ts": a ```diff block is a unified diff, and `::diff` draws the diff itself. Write the old lines in the first block and the new lines in the second, each in the file\'s language, like ```ts.',
    ]);
    expect(Object.values(document.meta.issueRules)).toEqual([
      "comark/diff/unknown-prop",
      "comark/diff/unified-diff",
    ]);
  });
});
