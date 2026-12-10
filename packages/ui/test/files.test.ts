import { parseMarkdown } from "comark";
import { textContent } from "comark/utils";
import { describe, expect, it } from "vite-plus/test";
import { childrenOf, isElement, walk } from "../../../shared/nodes.ts";
import { lint } from "../../lint/src/index.ts";
import html from "../src/html.ts";

const offline = { icon: { fetch: false as const }, chips: { download: false } };
const file = (info: string, source: string) => `\`\`\`\`${info}\n${source}\n\`\`\`\``;
const folder = (...files: string[]) => `::files\n${files.join("\n\n")}\n::`;

describe("::files in the preset", () => {
  it("names each Markdown file in its code-note diagnostics", async () => {
    const markdown = "```js\nx = 1 // <2>\n```\n\n1. The note.";
    const warnings = (
      await lint(
        folder(file("md [guide.md]", markdown), file("md [docs/install.md]", markdown)),
        html(offline),
      )
    ).filter(({ rule }) => rule.startsWith("comark/code-notes/"));
    expect(warnings).toHaveLength(4);
    for (const path of ["guide.md", "docs/install.md"]) {
      expect(
        warnings
          .filter(({ message }) => message.includes(JSON.stringify(path)))
          .map(({ rule }) => rule)
          .sort(),
      ).toEqual(["comark/code-notes/marker-without-note", "comark/code-notes/note-without-marker"]);
    }
  });

  it("keeps file source in languages that otherwise become document blocks", async () => {
    const sources = [
      ["csv", "data.csv", "name,count\na,1"],
      ["tsv", "data.tsv", "name\tcount\na\t1"],
      ["mermaid", "flow.mmd", "graph TD; A-->B;"],
      ["git-graph", "history.log", "* abc1234 (HEAD -> main) Initial commit"],
      ["math", "formula.tex", "x^2"],
      ["", "plain.txt", "No language"],
    ];
    const { nodes, meta } = await parseMarkdown(
      folder(...sources.map(([lang, path, source]) => file(`${lang} [${path}]`, source!))),
      html(offline),
    );
    const code: unknown[] = [];
    walk(nodes, (node) => {
      if (node[0] === "pre") code.push([node[1].language ?? "", textContent(node)]);
    });
    expect(code).toEqual(sources.map(([lang, , source]) => [lang, source]));
    expect(meta.issues ?? []).toEqual([]);
  });

  it("scopes headings and footnotes to each file and leaves them out of the outline", async () => {
    const markdown = "## Install\n\n[Install](#install) and a note[^one].\n\n[^one]: Note.";
    const { nodes } = await parseMarkdown(
      `::toc\n::\n\n## Install\n\n${folder(file("md [a.md]", markdown), file("md [b.md]", markdown))}`,
      html(offline),
    );
    const ids: string[] = [];
    walk(nodes, (node) => {
      if (typeof node[1].id === "string") ids.push(node[1].id);
    });
    expect(new Set(ids).size).toBe(ids.length);
    const toc = nodes.find((node) => isElement(node) && node[0] === "toc");
    expect(toc && textContent(toc).trim()).toBe("Install");
    let panels = 0;
    walk(nodes, (panel) => {
      if (panel[1].class !== "cfs-panel") return;
      panels++;
      const local = new Set<string>();
      const links: string[] = [];
      walk(childrenOf(panel), (node) => {
        if (typeof node[1].id === "string") local.add(node[1].id);
        if (typeof node[1].href === "string" && node[1].href.startsWith("#"))
          links.push(node[1].href.slice(1));
      });
      expect(links.length).toBeGreaterThanOrEqual(3);
      expect(links.every((id) => local.has(id))).toBe(true);
    });
    expect(panels).toBe(2);
  });

  it("keeps literal Markdown placeholders and leaves all code text intact", async () => {
    const { nodes } = await parseMarkdown(
      folder(
        file(
          "md [a.md]",
          [
            "A :word and {name}",
            "",
            "    echo {name}",
            "",
            "> ```js",
            "> const x = {name};",
            "> ```",
            "",
            "``use ` and {name}``",
            "",
            "[elsewhere](https://example.com/{name})",
          ].join("\n"),
        ),
      ),
      html(offline),
    );
    const code: string[] = [];
    let prose = "";
    walk(nodes, (node) => {
      if (node[1].class === "cfs-source") return false;
      if (node[1].class === "cfs-prose") prose = textContent(node);
      if (node[0] === "code") code.push(textContent(node));
    });
    expect(code).toEqual(["echo {name}", "const x = {name};", "use ` and {name}"]);
    expect(prose).toContain("A :word and {name}");
  });

  it("keeps code-note markers in file source and attaches notes to the surrounding document's fence", async () => {
    const { nodes, meta } = await parseMarkdown(
      [
        folder(file("md [a.md]", "```js\nx = 1\n```"), file("js [a.js]", "y = 2 // <1>")),
        file("js", "z = 3 // <1>"),
        "1. The note.",
      ].join("\n\n"),
      html(offline),
    );
    const source: string[] = [];
    let markerCount = 0;
    walk(nodes, (node) => {
      if (node[1].class === "cfs-source") source.push(textContent(node));
      if (node[1].class === "cn-marker" && node[1]["aria-label"] === "Note 1") markerCount++;
    });
    expect(source).toContain("y = 2 // <1>");
    expect(markerCount).toBe(1);
    expect(meta.issues ?? []).toEqual([]);
  });

  it("highlights an annotated preview before drawing its linked markers", async () => {
    const markdown = "```js\nx = 1 // <1>\n```\n\n1. The note.";
    const highlighted: string[] = [];
    const { nodes, meta } = await parseMarkdown(
      folder(file("md [a.md]", markdown), file("md [b.md]", markdown)),
      html({
        ...offline,
        shiki: {
          maxBlocks: 1,
          themes: { light: "test" },
          highlighter: () => ({
            codeToTokens: (content) => {
              highlighted.push(content);
              return { tokens: [[{ content, color: "#123456" }]] };
            },
          }),
        },
      }),
    );
    expect(highlighted).toEqual(["x = 1"]);
    expect(Object.values(meta.issueRules)).toEqual(Array(3).fill("comark/shiki/too-many-blocks"));
    const markerIds: string[] = [];
    walk(nodes, (node) => {
      if (node[1].class !== "cfs-prose") return;
      const ids = new Set<string>();
      const links: string[] = [];
      let colored = false;
      walk(childrenOf(node), ([, attrs]) => {
        if (typeof attrs.id === "string") ids.add(attrs.id);
        if (typeof attrs.href === "string") links.push(attrs.href.slice(1));
        if (attrs.style === "color:#123456") colored = true;
        if (attrs["aria-label"] === "Note 1" && typeof attrs.id === "string")
          markerIds.push(attrs.id);
      });
      expect(colored).toBe(markerIds.length === 1);
      expect(links).toHaveLength(2);
      expect(links.every((id) => ids.has(id))).toBe(true);
    });
    expect(new Set(markerIds).size).toBe(2);
  });

  it.each([
    [{ maxBlocks: 1 }, "comark/shiki/too-many-blocks"],
    [{ maxSource: 5 }, "comark/shiki/source-too-long"],
  ])("shares the highlight budget across file previews and sources (%j)", async (limits, rule) => {
    const calls: string[] = [];
    const { meta } = await parseMarkdown(
      folder(file("md [a.md]", "```js\nx = 1\n```"), file("md [b.md]", "```js\ny = 2\n```")),
      html({
        ...offline,
        shiki: {
          ...limits,
          themes: { light: "test" },
          highlighter: (lang) => {
            calls.push(lang);
            return { codeToTokens: (content) => ({ tokens: [[{ content }]] }) };
          },
        },
      }),
    );
    expect(calls).toEqual(["js"]);
    expect(Object.values(meta.issueRules)).toEqual([rule, rule, rule]);
  });
});
