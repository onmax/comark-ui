import { renderHtmlFromDocument } from "@comark/html";
import { parseMarkdown } from "comark";
import shiki from "comark/plugins/shiki";
import { describe, expect, it } from "vite-plus/test";
import diffPlugin, { components } from "../src/html.ts";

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
// Each row's class, its two line numbers, and its code without tags, per file.
const rows = (html: string) =>
  [...html.matchAll(/<tr class="cd-(\w+)"[^>]*>(.*?)<\/tr>/g)].map(([, kind, cells]) => {
    const numbers = [
      ...cells!.matchAll(/<td class="cd-num"(?: colspan="2")?(?: data-line="(\d+)")?>/g),
    ].map(([, n]) => n ?? "");
    const code = /<td class="cd-line">(.*)<\/td>/.exec(cells!)![1]!.replaceAll(/<[^>]+>/g, "");
    return [kind, ...numbers, code].join(" ").replaceAll("&gt;", ">");
  });

describe("::pull", () => {
  it("draws every file of a git diff, closed by default, with hunks and line numbers", async () => {
    for (const highlight of [false, true]) {
      const { issues, html } = await run(pull('{title="Retry failed uploads"}'), highlight);
      expect(issues).toEqual([]);
      expect(html).toMatch(/^<details class="cd-pull" data-comark-frame><summary/);
      expect(html).toContain(
        '<span class="cd-label">Retry failed uploads</span><span class="cd-file">3 files</span>',
      );
      expect(html).toContain('<span class="cd-added">+6</span> <span class="cd-removed">−2</span>');
      expect(html).toContain('<details class="cd-pull-file" data-not-typeset id="cd-');
      expect(html).toContain('data-path="src/upload.ts" open>');
      expect(html).toMatch(/data-path="pnpm-lock.yaml"><summary/);
      expect(html).toContain('<span class="cd-status" data-status="added">Added</span>');
      expect(rows(html).slice(0, 8)).toEqual([
        "hunk  @@ -10,5 +10,6 @@ export async function upload(file: File) {",
        "same 10 10   const body = new FormData();",
        'same 11 11   body.append("file", file);',
        'del 12    const response = await fetch(url, { method: "POST", body });',
        'add  12   const response = await retry(() => fetch(url, { method: "POST", body }));',
        "add  13   if (!response.ok) throw new Error(response.statusText);",
        "same 13 14   return response.json();",
        "same 14 15 }",
      ]);
    }
  });

  it("highlights each file in its own language and marks the changed words", async () => {
    const { html } = await run(pull(), true);
    expect(html).toMatch(/<table class="cd-code shiki [^"]*"/);
    expect(html).toContain("<ins>retry</ins>");
    expect(html).toContain("@@ -0,0 +1,3 @@");
    expect(html).toMatch(/data-path="src\/upload.ts" open>.*?<span style="color:/s);
  });

  it("groups files by scope, with each scope's summary", async () => {
    const body = `:::scope{title="Retry"}\nUploads retry **once** before they fail.\n${fence}diff\n${gitDiff}${fence}\n:::`;
    const { issues, html } = await run(pull("{open}", body));
    expect(issues).toEqual([]);
    expect(html).toMatch(/^<details class="cd-pull" data-comark-frame open>/);
    expect(html).toContain(
      '<p class="cd-scope-title" data-not-typeset>Retry</p><div class="cd-scope-summary"><p>Uploads retry <strong>once</strong> before they fail.</p></div>',
    );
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
});
