import { renderHtmlFromDocument } from "@comark/html";
import { parseMarkdown } from "comark";
import shiki from "@comark/plugin-shiki";
import { describe, expect, it } from "vite-plus/test";
import diffPlugin, { components } from "../src/html.ts";
import { css } from "../src/styles.ts";

const fence = "```";
const gitDiff = `diff --git a/src/upload.ts b/src/upload.ts
index 3b18e51..a9c2f0d 100644
--- a/src/upload.ts
+++ b/src/upload.ts
@@ -10,5 +10,6 @@ export async function upload(file: File) {
   const body = new FormData();
   body.append("file", file);
-  const response = await fetch(url, { method: "POST", body });
+  const response = await retry(() => fetch(url, { method: "POST", body }));
+  if (!response.ok) throw new Error(response.statusText);
   return response.json();
 }
diff --git a/src/retry.ts b/src/retry.ts
new file mode 100644
index 0000000..e69de29
--- /dev/null
+++ b/src/retry.ts
@@ -0,0 +1,3 @@
+export async function retry<T>(run: () => Promise<T>) {
+  return run().catch(() => run());
+}
diff --git a/pnpm-lock.yaml b/pnpm-lock.yaml
index 1..2 100644
--- a/pnpm-lock.yaml
+++ b/pnpm-lock.yaml
@@ -1,2 +1,2 @@
-lockfileVersion: '9.0'
+lockfileVersion: '9.1'
 settings: {}
`;

async function run(markdown: string, highlight = false) {
  const document = await parseMarkdown(markdown, {
    plugins: highlight ? [diffPlugin(), shiki()] : [diffPlugin()],
  });
  const html = await renderHtmlFromDocument(document, { components });
  return {
    issues: document.meta.issues,
    rules: document.meta.issueRules,
    html: html.replace(/<style data-comark-diff>.*?<\/style>/s, ""),
  };
}

const pull = (props = "", body = `${fence}diff\n${gitDiff}${fence}`) =>
  `::pull${props}\n${body}\n::\n`;
// Each row's class, its old and new line numbers, the one it shows, and its code without tags, per file.
const rows = (html: string) =>
  [...html.matchAll(/<tr class="cd-(\w+)"([^>]*)>(.*?)<\/tr>/g)].map(([, kind, attrs, cells]) => {
    const old = /data-old="(\d+)"/.exec(attrs!)?.[1] ?? "";
    const next = /data-new="(\d+)"/.exec(attrs!)?.[1] ?? "";
    const shown = /<td class="cd-num"(?: data-line="(\d+)")?[^>]*>/.exec(cells!)![1] ?? "";
    const code = /<td class="cd-line">(.*)<\/td>/
      .exec(cells!)![1]!
      .replace(/<svg class="cd-eof".*?<\/svg>/, "")
      .replaceAll(/<[^>]+>/g, "");
    return [kind, old, next, shown, code].join(" ").replaceAll("&gt;", ">");
  });

describe("::pull", () => {
  it("leaves its inline margins to the page, so a pull marked data-wide grows past the column", () => {
    const shared = css.match(/:where\(\.cd,\.cd-pull\)\{[^}]*\}/)?.[0];
    expect(shared).toContain("margin-block:1.5rem");
    expect(shared).not.toMatch(/margin(-inline)?:/);
  });

  it("leaves a file's code on the page, so the page's grain runs through it", () => {
    expect(css.match(/\.cd-pull-file\{[^}]*\}/)?.[0]).not.toContain("background");
  });

  it("draws every file of a git diff, closed by default, with a tree of its files, hunks and line numbers", async () => {
    for (const highlight of [false, true]) {
      const { issues, html } = await run(pull('{title="Retry failed uploads"}'), highlight);
      expect(issues).toEqual([]);
      expect(html).toMatch(/^<details class="cd-pull"><summary/);
      expect(html).toContain(
        '<span class="cd-title">Retry failed uploads</span><span class="cd-meta"><span class="cd-counts"><span class="cd-added">+6</span><span class="cd-removed">−2</span></span><span>3 files</span></span>',
      );
      expect(html).toMatch(
        /<nav class="cd-tree"[^>]*><ul><li><span class="cd-tree-row">.*?<span class="cd-tree-name">src<\/span><\/span><ul>/,
      );
      expect(html).toMatch(
        /<a class="cd-tree-row" href="#cd-\w+" data-file="src\/retry.ts">.*?<span class="cd-tree-name">retry.ts<\/span><span class="cd-size" data-size="xs" title="3 lines changed">XS<\/span><\/a>/,
      );
      expect(html).not.toMatch(/<a class="cd-tree-row"(?:(?!<\/a>).)*cd-(?:status|counts)/);
      expect(html).toContain(
        '<details class="cd-pull-file" data-comark-frame data-not-typeset id="cd-',
      );
      expect(html).toContain('data-path="src/upload.ts" open data-panel>');
      expect(html).toMatch(/data-path="pnpm-lock.yaml" data-panel data-inactive><summary/);
      expect(html).toContain('<abbr class="cd-status" data-status="added" title="Added">A</abbr>');
      expect(html).toContain(
        'aria-label="Removed line 12"><span class="cd-sign" aria-hidden="true">−</span>',
      );
      expect(html).toContain(
        'aria-label="Added line 12"><span class="cd-sign" aria-hidden="true">+</span>',
      );
      expect(rows(html).slice(0, 8)).toEqual([
        "hunk 10 10  export async function upload(file: File) {",
        "same 10 10 10   const body = new FormData();",
        'same 11 11 11   body.append("file", file);',
        'del 12  12   const response = await fetch(url, { method: "POST", body });',
        'add  12 12   const response = await retry(() => fetch(url, { method: "POST", body }));',
        "add  13 13   if (!response.ok) throw new Error(response.statusText);",
        "same 13 14 14   return response.json();",
        "same 14 15 15 }",
      ]);
    }
  });

  it("sizes each file in the tree by the lines it changes, and links the pull request by its number", async () => {
    const lines = (count: number) =>
      Array.from({ length: count }, (_, at) => `+line ${at}`).join("\n");
    const file = (name: string, count: number) =>
      `diff --git a/${name} b/${name}\nnew file mode 100644\n--- /dev/null\n+++ b/${name}\n@@ -0,0 +1,${count} @@\n${lines(count)}\n`;
    const sizes = [9, 10, 30, 100, 500].map((count) => file(`f${count}.ts`, count)).join("");
    const { html } = await run(
      pull('{href="https://github.com/acme/app/pull/42"}', `${fence}diff\n${sizes}${fence}`),
    );
    expect(
      [...html.matchAll(/class="cd-size" data-size="(\w+)"/g)].map(([, size]) => size),
    ).toEqual(["xs", "s", "m", "l", "xl"]);
    expect(html).toContain(
      '<span>5 files</span><a class="cd-pull-ref" href="https://github.com/acme/app/pull/42" title="https://github.com/acme/app/pull/42">#42</a></span>',
    );
    const other = await run(pull('{href="https://example.com/review/7"}'));
    expect(other.html).toContain('title="https://example.com/review/7">example.com/review/7</a>');
  });

  it("draws a lockfile that adds more lines than a function takes arguments", async () => {
    const count = 200_000;
    const added = Array.from({ length: count }, (_, at) => `+line ${at}`).join("\n");
    const lockfile = `diff --git a/pnpm-lock.yaml b/pnpm-lock.yaml\n--- a/pnpm-lock.yaml\n+++ b/pnpm-lock.yaml\n@@ -0,0 +1,${count} @@\n${added}\n`;
    const { html } = await run(pull("", `${fence}diff\n${lockfile}${fence}`));
    expect(html).toContain(`data-new="${count}"`);
  });

  it("only shortens PR numbers from the URL pathname", async () => {
    const other = await run(pull('{href="https://review.example.com/open?next=/pull/42"}'));
    expect(other.html).toContain(">review.example.com/open?next=/pull/42</a>");
    const numbered = await run(pull('{href="https://github.com/acme/app/pull/42?tab=files#diff"}'));
    expect(numbered.html).toContain(">#42</a>");
  });

  it("highlights each file in its own language and marks the changed words", async () => {
    const { html } = await run(pull(), true);
    expect(html).toMatch(/<table class="cd-code shiki [^"]*"/);
    expect(html).toContain("<ins>retry</ins>");
    expect(html).toMatch(/data-path="src\/upload.ts" open data-panel>.*?<span style="color:/s);
  });

  it("keeps header-like hunk rows and decodes Git paths", async () => {
    const patch = String.raw`diff --git "a/caf\303\251.sql" "b/caf\303\251.sql"
--- "a/caf\303\251.sql"
+++ "b/caf\303\251.sql"
@@ -1,2 +1,2 @@
--- old comment
+++ new comment
 select 1;
diff --git "a/a\tb.txt" "b/caf\303\251.txt"
similarity index 100%
rename from "a\tb.txt"
rename to "caf\303\251.txt"
diff --git "a/na\303\257ve.bin" "b/na\303\257ve.bin"
Binary files "a/na\303\257ve.bin" and "b/na\303\257ve.bin" differ
`;
    const { html } = await run(pull("", `${fence}diff\n${patch}${fence}`));
    expect([...html.matchAll(/data-path="([^"]+)"/g)].map(([, path]) => path)).toEqual([
      "café.sql",
      "café.txt",
      "naïve.bin",
    ]);
    expect(html).toContain('class="cd-path cd-from">a\tb.txt →');
    expect(rows(html)).toEqual([
      "hunk 1 1  ",
      "del 1  1 -- old comment",
      "add  1 1 ++ new comment",
      "same 2 2 2 select 1;",
    ]);
  });

  it("ends a hunk before the next plain unified header, even with no new lines", async () => {
    const patch = String.raw`--- a/deleted.sql
+++ /dev/null
@@ -1 +0,0 @@
--- deleted comment
\ No newline at end of file
--- /dev/null
+++ b/added.sql
@@ -0,0 +1 @@
+++ added comment
`;
    const { html } = await run(pull("", `${fence}diff\n${patch}${fence}`));
    expect([...html.matchAll(/data-path="([^"]+)"/g)].map(([, path]) => path)).toEqual([
      "deleted.sql",
      "added.sql",
    ]);
    expect(rows(html)).toEqual([
      "hunk 1 0  ",
      "del 1  1 -- deleted comment",
      "hunk 0 1  ",
      "add  1 1 ++ added comment",
    ]);
  });

  it("marks a line git says ends its file without a newline", async () => {
    const patch = String.raw`diff --git a/a.txt b/a.txt
--- a/a.txt
+++ b/a.txt
@@ -1,2 +1,2 @@
 keep
-old
\ No newline at end of file
+new
\ No newline at end of file
`;
    const { issues, html } = await run(pull("", `${fence}diff\n${patch}${fence}`));
    expect(issues).toEqual([]);
    expect(rows(html)).toEqual(["hunk 1 1  ", "same 1 1 1 keep", "del 2  2 old", "add  2 2 new"]);
    const marked = [...html.matchAll(/<tr class="cd-(\w+)"(?:(?!<\/tr>).)*?<\/tr>/g)]
      .filter(([row]) => row.includes('aria-label="No newline at end of file"'))
      .map(([, kind]) => kind);
    expect(marked).toEqual(["del", "add"]);
  });

  it("highlights the old and new code apart, so a removed line's open string doesn't color the added ones", async () => {
    const patch = `diff --git a/a.ts b/a.ts
--- a/a.ts
+++ b/a.ts
@@ -1,2 +1,2 @@
-const a = \`open
+const a = 1;
+const b = 2;
`;
    const { issues, html } = await run(pull("", `${fence}diff\n${patch}${fence}`), true);
    expect(issues).toEqual([]);
    const colors = (kind: string) =>
      [...html.matchAll(new RegExp(`<tr class="cd-${kind}"(?:(?!</tr>).)*?</tr>`, "g"))].map(
        ([row]) => /<span style="color:([^;"]+)[^>]*>const</.exec(row)?.[1],
      );
    const [keyword] = colors("del");
    expect(keyword).toBeDefined();
    expect(colors("add")).toEqual([keyword, keyword]);
  });

  it("reports a git diff holding a line git doesn't print, and a scope nested where the pull can't draw it", async () => {
    const patch = (extra: string) =>
      `diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-old\n+new\n${extra}`;
    const garbage = await run(
      pull("", `${fence}diff\ndiff --git a/src/a.ts b/src/a.ts\nnot a diff at all\n${fence}`),
    );
    expect(garbage.issues).toEqual([
      '`::pull` 1: the diff of `src/a.ts` holds a line git doesn\'t print, "not a diff at all". Paste `git diff` output as it is, with nothing added between its lines.',
    ]);
    const after = await run(pull("", `${fence}diff\n${patch("Looks good to me\n")}${fence}`));
    expect(Object.values(after.rules ?? {})).toEqual(["comark/diff/pull-unreadable-diff"]);
    const note = await run(pull("", `${fence}diff\n${patch("\\ Reviewer note\n")}${fence}`));
    expect(Object.values(note.rules ?? {})).toEqual(["comark/diff/pull-unreadable-diff"]);
    expect(note.html).not.toContain('class="cd-eof"');
    const signed = await run(pull("", `${fence}diff\n${patch("-- \n2.43.0\n\n")}${fence}`));
    expect(signed.issues).toEqual([]);
    const binary = await run(
      pull(
        "",
        `${fence}diff\ndiff --git a/a.png b/a.png\nindex 1..2 100644\nGIT binary patch\nliteral 3\nKcmZ?wbNK)Q2LJ#7\n\nliteral 0\nHcmV?d00001\n\n${fence}`,
      ),
    );
    expect(binary.issues).toEqual([]);
    const nested = await run(
      pull(
        "",
        `:::scope{title=Outer}\n::::scope{title=Inner}\n${fence}diff\n${patch("")}${fence}\n::::\n:::`,
      ),
    );
    expect(Object.values(nested.rules ?? {}).sort()).toEqual([
      "comark/diff/pull-missing-diff",
      "comark/diff/scope-outside-pull",
    ]);
    expect(nested.issues).toContain(
      "`:::scope` 2 sits inside a `scope` block, so its `::pull` doesn't draw it. Move it up to sit directly inside the `::pull`, beside the other scopes.",
    );
  });

  it("keeps unscoped runs in place and gives every scope and file its own fragment", async () => {
    const file = (name: string) =>
      `${fence}diff\n--- a/${name}\n+++ b/${name}\n@@ -1 +1 @@\n-old\n+new\n${fence}`;
    const block = pull(
      "",
      `${file("first.ts")}\n:::scope{title=Middle}\n${file("middle.ts")}\n:::\n${file("last.ts")}\n${file("first.ts")}`,
    );
    const { html } = await run(`${block}\n${block}`);
    const sections = html.split('<details class="cd-pull">').slice(1);
    expect(sections).toHaveLength(2);
    const allIds = new Set<string>();
    for (const section of sections) {
      expect([...section.matchAll(/data-path="([^"]+)"/g)].map(([, path]) => path)).toEqual([
        "first.ts",
        "middle.ts",
        "last.ts",
        "first.ts",
      ]);
      const ids = [...section.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id!);
      const links = [...section.matchAll(/ href="#([^"]+)"/g)].map(([, id]) => id!);
      expect(links.toSorted()).toEqual(ids.toSorted());
      for (const id of ids) {
        expect(allIds.has(id)).toBe(false);
        allIds.add(id);
      }
    }
  });

  it("groups files by scope, with each scope's summary, and links the scopes when there are several", async () => {
    const scope = (title: string) =>
      `:::scope{title="${title}"}\nUploads retry **once** before they fail.\n${fence}diff\n${gitDiff}${fence}\n:::`;
    const one = await run(pull("{open}", scope("Retry")));
    expect(one.issues).toEqual([]);
    expect(one.html).toMatch(/^<details class="cd-pull" open>/);
    expect(one.html).toMatch(
      /<p class="cd-scope-title" data-not-typeset>Retry<\/p><span class="cd-meta">.*?<\/span><div class="cd-scope-summary"><p>Uploads retry <strong>once<\/strong> before they fail.<\/p><\/div>/,
    );
    expect(one.html).not.toContain('class="cd-scopes"');
    const two = await run(pull("{open}", `${scope("Retry")}\n${scope("Errors")}`));
    const links = [
      ...two.html.matchAll(/<a href="#(cd-scope-\w+)"><span class="cd-scope-name">(\w+)</g),
    ];
    expect(links.map(([, , title]) => title)).toEqual(["Retry", "Errors"]);
    expect(two.html).not.toContain('class="cd-scope-title"');
    for (const [, id] of links) expect(two.html).toContain(`<section class="cd-scope" id="${id}">`);
  });

  it("reports a pull with no diff, a fence it can't read, a scope without a title, and one outside a pull", async () => {
    const { rules } = await run(
      `::pull{tilte=x}\n:::scope\n${fence}ts\nconst a = 1\n${fence}\n:::\n::\n\n:::scope{title=a}\nHi\n:::\n`,
    );
    expect(Object.values(rules ?? {}).sort()).toEqual([
      "comark/diff/pull-missing-diff",
      "comark/diff/pull-unknown-prop",
      "comark/diff/pull-unreadable-diff",
      "comark/diff/scope-missing-title",
      "comark/diff/scope-outside-pull",
    ]);
  });

  it("reports a submodule summary separately, even in a diff with no regular files", async () => {
    const summary = "Submodule deps/my lib 5e4f3ad..9719442:\n  > Update dependency\n";
    for (const patch of [summary, `${gitDiff}${summary}${gitDiff.replaceAll("src/", "later/")}`]) {
      const { rules, issues, html } = await run(pull("", `${fence}diff\n${patch}${fence}`));
      expect(Object.values(rules ?? {})).toEqual(["comark/diff/pull-unreadable-diff"]);
      expect(issues?.[0]).toContain("submodule summary for `deps/my lib`");
      expect(issues?.[0]).toContain("--submodule=short");
      expect(html).not.toContain("Update dependency");
      if (patch !== summary) {
        expect(html).toContain("src/upload.ts");
        expect(html).toContain("later/upload.ts");
      }
    }
  });
});
