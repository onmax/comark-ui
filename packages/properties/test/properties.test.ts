import { runInThisContext } from "node:vm";
import { createHtmlRenderer, renderHtmlFromDocument } from "@comark/html";
import { createMarkdownParser, parseMarkdown } from "comark";
import { describeTime } from "comark-time/client";
import { describe, expect, it } from "vite-plus/test";
import properties, { components, scripts } from "../src/html.ts";

const render = (markdown: string, options = {}) =>
  createHtmlRenderer({ plugins: [properties(options)], components })(markdown).then((html) =>
    html
      .replace(/<style[^>]*>.*?<\/style>/gs, "")
      .replace(/<script>.*?<\/script>/gs, "")
      .replace(/>\s+/g, ">")
      .replace(/\s+</g, "<"),
  );
// comark-time's markup: the date with its year until the script makes it relative, and the full date in the tooltip.
const date = (datetime: string, label: string, tip: string, extra = "") =>
  new RegExp(
    `<time class="ctm" datetime="${datetime}" data-mode="absolute" tabindex="0" aria-describedby="(cfm-[\\w-]+)"${extra}>` +
      `${label}<span class="ctm-tip" role="tooltip" id="\\1"><span class="ctm-pill">${tip}</span></span></time>`,
  );
const issues = async (markdown: string, options = {}) =>
  (await parseMarkdown(markdown, { plugins: [properties(options)] })).meta.issues;
const review = [
  "---",
  "title: Palette page",
  "tags: [colors, docs]",
  "author: onmax",
  "status: Ready for review",
  "pr: https://github.com/onmax/comark-ui/pull/111",
  "date: 2026-10-23",
  "---",
  "",
  "Body",
].join("\n");

describe("comark-properties", () => {
  it("gives repeated boxes and separate documents their own tooltip IDs", async () => {
    const markdown = "---\ndate: 2026-11-02\n---\n\n::properties\n::\n\n::properties\n::";
    const english = await render(markdown);
    const german = await render(markdown, { locale: "de-DE" });
    const combined = english + german;
    const ids = [...combined.matchAll(/role="tooltip" id="([^"]+)"/g)].map((match) => match[1]);
    const references = [...combined.matchAll(/aria-describedby="([^"]+)"/g)].map(
      (match) => match[1],
    );
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
    expect(references).toEqual(ids);
  });

  it("shows the chosen keys at the top, in order, and inlines the styles once", async () => {
    const html = await render(review);
    expect(html.startsWith('<dl class="cfm" data-comark-frame data-comark-properties-dates>')).toBe(
      true,
    );
    expect(html.endsWith("</dl><p>Body</p>")).toBe(true);
    for (const row of [
      '<div data-key="status" data-kind="status"><dt>Status</dt><dd><span class="cfm-status">Ready for review</span></dd></div>' +
        '<div data-key="pr" data-kind="pr"><dt>PR</dt><dd><a href="https://github.com/onmax/comark-ui/pull/111">onmax/comark-ui#111</a></dd></div>' +
        '<div data-key="author" data-kind="person"><dt>Author</dt><dd>onmax</dd></div>' +
        '<div data-key="date" data-kind="date"><dt>Date</dt><dd><time ',
      '</time></dd></div><div data-key="tags" data-kind="tags"><dt>Tags</dt><dd><span class="cfm-tag">colors</span><span class="cfm-tag">docs</span></dd></div>',
    ])
      expect(html).toContain(row);
    expect(html).toMatch(date("2026-10-23", "Oct 23, 2026", "Fri, Oct 23, 2026"));
    const raw = await createHtmlRenderer({ plugins: [properties()], components })(review);
    expect(raw.match(/<style data-comark-properties>/g)).toHaveLength(1);
    expect(await issues(review)).toEqual([]);
  });

  it("writes a date and an instant in comark-time's markup, readable before any script runs", async () => {
    const html = await render(
      "---\ndate: 2026-11-15T22:30:00-05:00\nshipped: 2026-11-02T09:30:00Z\nplanned: 2026-12-01 10:00\nwhen: 2026-02-30\n---\n",
      { keys: ["date", "shipped", "planned", "when"] },
    );
    // The server's text is the date with its year in UTC, which a cached copy can't get wrong the way "2 days ago" can.
    expect(html).toMatch(
      date("2026-11-16T03:30:00Z", "Nov 16, 2026", "Mon, Nov 16, 2026, 3:30\\sAM UTC"),
    );
    expect(html).toMatch(
      date("2026-11-02T09:30:00Z", "Nov 2, 2026", "Mon, Nov 2, 2026, 9:30\\sAM UTC"),
    );
    expect(html).toMatch(
      date("2026-12-01T10:00:00Z", "Dec 1, 2026", "Tue, Dec 1, 2026, 10:00\\sAM UTC"),
    );
    expect(html).toContain(
      '<div data-key="when" data-kind="date"><dt>When</dt><dd><span>2026-02-30</span>',
    );
  });

  it("includes the date refresh script and comark-time's styles once", async () => {
    const renderer = createHtmlRenderer({ plugins: [properties()], components });
    const html = await renderer(`${review}\n\n::properties\n::\n\n::properties\n::`);
    const [relativize, escape] = scripts;
    expect(html.match(/<style data-comark-time>/g)).toHaveLength(1);
    expect(html.split(`<script>${escape}</script>`)).toHaveLength(2);
    expect(html.split(`</dl><script>${relativize}</script>`)).toHaveLength(2);
    expect(html.match(/data-comark-properties-dates>/g)).toHaveLength(2);
    expect(relativize).toMatch(/^\(function\b[^(]*\(/);
    // An inlined script can't import, so comark-time's describeTime goes in whole.
    expect(relativize.replaceAll("\u2028", "\n")).toContain(describeTime.toString());
    expect(await renderer("---\nstatus: Draft\n---\n")).not.toContain("<script>");

    const fixed = await render(review, { locale: "de-DE" });
    expect(fixed).toMatch(
      date("2026-10-23", "23\\. Okt\\. 2026", "Fr\\., 23\\. Okt\\. 2026", ' lang="de-DE"'),
    );
  });

  it("writes each document's dates in its own locale, whatever came before", async () => {
    for (const [locale, label, tip] of [
      [undefined, "Oct 23, 2026", "Fri, Oct 23, 2026"],
      ["de-DE", "23\\. Okt\\. 2026", "Fr\\., 23\\. Okt\\. 2026"],
      [undefined, "Oct 23, 2026", "Fri, Oct 23, 2026"],
    ] as const)
      expect(await render(review, { locale })).toMatch(
        date("2026-10-23", label, tip, locale ? ` lang="${locale}"` : ""),
      );
  });

  it("inlines a date script that runs without comark-time's module", async () => {
    // The second argument of the script's call is describeTime's source.
    const source = describeTime.toString();
    expect(scripts[0]).toContain(source.slice(0, source.indexOf("\n")));
    const alone: typeof describeTime = runInThisContext(`(${source})`);
    const options = { now: "2026-11-04T12:00:00Z", timeZone: "UTC" };
    for (const at of ["2026-11-02", "2026-10-13T09:30:00Z"])
      expect(alone(at, options)).toEqual(describeTime(at, options));
  });

  it("moves the automatic box when an explicit one arrives later in a stream", async () => {
    const plugins = [properties()];
    const parse = createMarkdownParser({ plugins });
    const first = "---\nstatus: Draft\n---\n\nFirst.\n\nSecond.\n\nThird.";
    const before = await parse(first, { streaming: true });
    const original = await renderHtmlFromDocument(before, { components });
    const markdown = first + "\n\n::properties\n::";
    const after = await parse(markdown, { streaming: true });
    expect(await renderHtmlFromDocument(after, { components })).toBe(
      await renderHtmlFromDocument(await parseMarkdown(markdown, { plugins }), { components }),
    );
    expect(after.meta.issues).toEqual([]);
    expect(await renderHtmlFromDocument(before, { components })).toBe(original);
  });

  it.each(["::properties\n::", "> ::properties{extra=foo}\n> Text\n> ::"])(
    "reports only authored problems when reusing %s",
    async (block) => {
      const plugins = [properties()];
      const parse = createMarkdownParser({ plugins });
      const first = "---\ndate: 2026-12-20\n---\n\n" + block + "\n\nOne.\n\nTwo.";
      const before = await parse(first, { streaming: true });
      const original = await renderHtmlFromDocument(before, { components });
      const markdown = first + "\n\nThree.";
      const after = await parse(markdown, { streaming: true });
      const full = await parseMarkdown(markdown, { plugins });
      expect(before.meta.issues).toEqual(full.meta.issues);
      expect(after.meta.issues).toEqual(full.meta.issues);
      expect(after.meta.issueRules).toEqual(full.meta.issueRules);
      expect(await renderHtmlFromDocument(before, { components })).toBe(original);
    },
  );

  it("goes where ::properties sits instead", async () => {
    const html = await render(review.replace("Body", "# Palette\n\n::properties\n::\n\nBody"));
    expect(html).toMatch(
      /^<h1 id="palette">Palette<\/h1><dl class="cfm" data-comark-frame data-comark-properties-dates>/,
    );
    expect(html.match(/class="cfm"/g)).toHaveLength(1);
  });

  it.each(["en_US", ""])("falls back and reports an invalid locale %j", async (locale) => {
    const options = { locale };
    expect(await render(review, options)).toMatch(
      date("2026-10-23", "Oct 23, 2026", "Fri, Oct 23, 2026"),
    );
    const { meta } = await parseMarkdown(review, { plugins: [properties(options)] });
    const message =
      "properties: `locale` is not a valid language tag, so dates are in English. Use a tag such as `de-DE`, or leave `locale` unset.";
    expect(meta.issues).toEqual([message]);
    expect(meta.issueRules[message]).toBe("comark/properties/invalid-locale");
  });

  it("takes its keys, labels, and placement from the options", async () => {
    const options = { keys: ["owner", "due", "pr"], labels: { due: "Due date" }, top: true };
    const html = await render(
      "---\nowner: maxi\ndue: 2026-11-01\npr: https://gitlab.com/group/project/-/merge_requests/7\n---\n\nBody",
      options,
    );
    expect(html).toContain(
      '<div data-key="owner" data-kind="text"><dt>Owner</dt><dd>maxi</dd></div><div data-key="due" data-kind="date"><dt>Due date</dt><dd><time ',
    );
    expect(html).toMatch(date("2026-11-01", "Nov 1, 2026", "Sun, Nov 1, 2026"));
    expect(html).toContain(">group/project#7</a>");
    expect(await render(review, { top: false })).not.toContain("cfm");
  });

  it("links other addresses by host and path, and escapes text", async () => {
    const html = await render(
      "---\nstatus: <b>wip</b> & co\npr: https://www.example.com/review/7?x=1\n---\n",
    );
    expect(html).toContain('<dd><span class="cfm-status">&lt;b&gt;wip&lt;/b&gt; & co</span></dd>');
    expect(html).toContain(
      '<a href="https://www.example.com/review/7?x=1">example.com/review/7</a>',
    );
  });

  it("gives plain list items a tag and leaves links for comark-chips to draw", async () => {
    const html = await render("---\ntags: [docs, https://example.com/spec]\n---\n");
    expect(html).toContain(
      '<dd><span class="cfm-tag">docs</span><a href="https://example.com/spec">example.com/spec</a></dd>',
    );
  });

  it("draws every link in the box as the same pill, an account's avatar chip too", async () => {
    const { css } = await import("../src/styles.ts");
    expect(css).toContain('.cfm .cp[data-kind="avatar"]{padding:');
    expect(css).toContain("box-shadow:inset 0 0 0 1px var(--_cp-ring)");
  });

  it("picks each other key's icon from its value", async () => {
    const html = await render(
      "---\nsite: https://example.com\ncount: 3\ndone: true\nlabels: [a]\nwhen: 2026-02-30\n---\n",
      { keys: ["site", "count", "done", "labels", "when"] },
    );
    expect([...html.matchAll(/data-kind="(\w+)"/g)].map((match) => match[1])).toEqual([
      "link",
      "number",
      "boolean",
      "tags",
      "date",
    ]);
  });

  it("shows nothing when the frontmatter has none of the keys", async () => {
    expect(await render("---\ntitle: Only a title\n---\n\nBody")).toBe("<p>Body</p>");
  });

  it("skips empty lists", async () => {
    expect(await render("---\ntags: []\n---\n\nBody")).toBe("<p>Body</p>");
    expect(await issues("---\ntags: []\n---\n\n::properties\n::")).toEqual([
      "`::properties` 1 has nothing to show: the frontmatter has none of `status`, `pr`, `author`, `date`, `tags`. Add one, or remove the block.",
    ]);
  });

  it("reports dictionaries without a prototype and still renders the other properties", async () => {
    const dictionary = { __proto__: null, name: "Maxi" };
    const earlier = {
      name: "earlier",
      post(state: { tree: { frontmatter: Record<string, unknown> } }) {
        Object.assign(state.tree.frontmatter, {
          author: dictionary,
          tags: ["docs", dictionary],
          stage: Symbol("draft"),
        });
      },
    };
    const document = await parseMarkdown("---\nstatus: Ready\n---\n\n::properties\n::", {
      plugins: [earlier, properties({ keys: ["status", "author", "tags", "stage"] })],
    });
    expect(Object.values(document.meta.issueRules)).toEqual([
      "comark/properties/invalid-value",
      "comark/properties/invalid-value",
    ]);
    const html = await renderHtmlFromDocument(document, { components });
    expect(html).toContain("Ready");
    expect(html).toContain("Symbol(draft)");
    expect(html).not.toContain('data-key="author"');
    expect(html).not.toContain('data-key="tags"');
  });

  it("reports each problem, naming the key or block and the fix", async () => {
    expect(
      await issues(
        "---\nstatus: {a: 1}\ntags: [[a]]\n---\n\n::properties\nText\n::\n\n::properties\n::",
      ),
    ).toEqual([
      "properties: `status` in the frontmatter is neither text, a number, a link, nor a list of them, so it isn't shown. Write it as one of those.",
      "properties: `tags` in the frontmatter is neither text, a number, a link, nor a list of them, so it isn't shown. Write it as one of those.",
      "`::properties` 1 drops the content inside it. Close the block with `::` on the line after it, and write text outside it.",
      "`::properties` 1 has nothing to show: the frontmatter has none of `status`, `pr`, `author`, `date`, `tags`. Add one, or remove the block.",
      "`::properties` 2 has nothing to show: the frontmatter has none of `status`, `pr`, `author`, `date`, `tags`. Add one, or remove the block.",
    ]);
  });

  it("names each issue's rule, and reports a prop it doesn't read", async () => {
    const { meta } = await parseMarkdown(
      '---\nstatus: {a: 1}\n---\n\n::properties{keys="status"}\nText\n::',
      { plugins: [properties()] },
    );
    expect(meta.issueRules).toEqual({
      "properties: `status` in the frontmatter is neither text, a number, a link, nor a list of them, so it isn't shown. Write it as one of those.":
        "comark/properties/invalid-value",
      "`::properties` 1 drops the content inside it. Close the block with `::` on the line after it, and write text outside it.":
        "comark/properties/content-dropped",
      "`::properties` 1: `keys` isn't a prop of `::properties`, so it's ignored. Choose the keys with the plugin's `keys` option.":
        "comark/properties/unknown-prop",
      "`::properties` 1 has nothing to show: the frontmatter has none of `status`, `pr`, `author`, `date`, `tags`. Add one, or remove the block.":
        "comark/properties/nothing-to-show",
    });
  });

  it("keeps the issues other plugins reported", async () => {
    const earlier = {
      name: "earlier",
      post(state: { tree: { meta: { issues?: string[] } } }) {
        state.tree.meta.issues = ["An earlier issue."];
      },
    };
    const { meta } = await parseMarkdown("::properties\n::", { plugins: [earlier, properties()] });
    expect(meta.issues[0]).toBe("An earlier issue.");
    expect(meta.issues).toHaveLength(2);
  });
});
