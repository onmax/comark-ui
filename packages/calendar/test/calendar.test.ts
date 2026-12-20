import { renderHtmlFromDocument } from "@comark/html";
import { createMarkdownParser, parseMarkdown } from "comark";
import { expect, it } from "vite-plus/test";
import calendar, { components, scripts } from "../src/html.ts";

async function render(markdown: string) {
  const doc = await parseMarkdown(markdown, { plugins: [calendar()] });
  const html = await renderHtmlFromDocument(doc, { components });
  return { html, issues: doc.meta.issues, rules: doc.meta.issueRules };
}

it("leaves all details readable before the script runs and emits one runtime", async () => {
  const md = `::calendar{tz="Europe/Madrid" lang="es"}
:::event{#proof at="2026-12-17T17:23" title="Winter"}
#summary
**Review** [proof](/proof)

#default
[Download](/download)

#footer
Send by Friday.
:::
::

::calendar
:::event{at="2027-01-01"}
#summary
New year
:::
::`;
  const { html, issues } = await render(md);
  expect(issues).toEqual([]);
  expect(html).toContain('data-summary="Review proof"');
  expect(html).not.toContain('href="/proof"');
  expect(html).toContain('href="/download"');
  expect(html).toContain('id="proof" data-at="2026-12-17T17:23"');
  expect(html).toContain('class="ccal-footer"');
  expect(html).toContain(">New year</strong>");
  expect(html.match(/<script>/g)).toHaveLength(1);
  expect(html).toContain(`<script>${scripts[0]}</script>`);
  expect(
    html.match(/<section class="ccal-event"[^>]+>/g)?.every((tag) => !tag.includes("hidden")),
  ).toBe(true);
});

it("reports bad ranges, dates and duplicate anchors without discarding Markdown", async () => {
  const { html, issues, rules } =
    await render(`::calendar{tz="nowhere" from="2026-12-30" to="2026-12-01"}
:::event{#one at="2026-12-17" title="One"}
One.
:::
:::event{#one at="2026-12-18" title="Two"}
Two.
:::
:::event{at="2026-02-29" title="Bad"}
Keep me.
:::
:::event{at="2026-12-17T24:07" title="Late"}
Also keep me.
:::
::`);
  expect(issues).toHaveLength(5);
  expect(Object.values(rules ?? {})).toContain("comark/calendar/invalid-event");
  expect(html.match(/id="one"/g)).toHaveLength(1);
  expect(html).toContain("Keep me.");
  expect(html).toContain("Also keep me.");
  expect(html).toContain('data-tz="UTC"');
});

it("accepts an empty week and resolves bound props without injecting markup", async () => {
  const { html, issues } = await render(`---
title: '<b>Title</b>'
---
::calendar{from="2026-12-28" to="2027-01-03"}
::
::calendar
:::event{at="2027-01-01" :title="frontmatter.title"}
Text.
:::
::`);
  expect(issues).toEqual([]);
  expect(html).toContain("&lt;b&gt;Title&lt;/b&gt;");
});

it.each(["", "> "])(
  "keeps summaries and issues when the stream reuses a calendar (%j)",
  async (prefix) => {
    const parse = createMarkdownParser({ plugins: [calendar()] });
    const block = [
      '::calendar{tz="nowhere"}',
      ':::event{#demo title="Demo" at="2026-12-20"}',
      "#summary",
      "Short summary",
      "",
      "#footer",
      "[Join](/call)",
      ":::",
      "::",
    ]
      .map((line) => prefix + line)
      .join("\n");
    let markdown = block;
    let previous;
    for (const tail of ["", "Space.", "More.", "# Later {#demo}", "More text.", "Last."]) {
      if (tail) markdown += "\n\n" + tail;
      const doc = await parse(markdown, { streaming: true });
      const html = await renderHtmlFromDocument(doc, { components });
      if (previous)
        expect(await renderHtmlFromDocument(previous.doc, { components })).toBe(previous.html);
      expect({ html, issues: doc.meta.issues, rules: doc.meta.issueRules }).toEqual(
        await render(markdown),
      );
      previous = { doc, html };
    }
  },
);
