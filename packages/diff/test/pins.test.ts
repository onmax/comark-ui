// @vitest-environment happy-dom
import { renderHtmlFromDocument } from "@comark/html";
import { parseMarkdown } from "comark";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";
import diffPlugin, { components, scripts } from "../src/html.ts";

// Read through a plain path, since Vite turns a template in `new URL(…, import.meta.url)` into a glob under happy-dom.
const fixture = (name: string) => readFileSync(join(import.meta.dirname, "fixtures", name), "utf8");

async function render() {
  const document = await parseMarkdown(fixture("pull.md"), { plugins: [diffPlugin()] });
  return renderHtmlFromDocument(document, { components });
}

// Drop stores a comment's pin as a selector that ends at the nearest id, such as
// `#cd-1xfile3 > div > table > tbody > tr:nth-of-type(12)`. `pull-files.json` holds each file's element as the
// renderer drew it before the file browser, so a pin saved then still finds its line.
it("draws each file's element and everything in it as before the file browser", async () => {
  document.body.innerHTML = await render();
  const files = [...document.querySelectorAll<HTMLElement>('[id^="cd-"][id*="xfile"]')];
  const before: Record<string, string> = JSON.parse(fixture("pull-files.json"));
  expect(files.map((file) => file.id)).toEqual(Object.keys(before));
  for (const file of files) {
    const copy = file.cloneNode(true) as HTMLElement;
    copy.removeAttribute("data-panel");
    copy.removeAttribute("data-inactive");
    expect(copy.outerHTML).toBe(before[file.id]);
  }
});

it("draws each scope as the shared file browser, the first file shown", async () => {
  const html = await render();
  document.body.innerHTML = html;
  const browsers = [...document.querySelectorAll(".cd-scope-body[data-browser]")];
  expect(browsers).toHaveLength(2);
  for (const browser of browsers) {
    const panels = [...browser.querySelectorAll(":scope>.cd-files>[data-panel]")];
    expect(panels.map((panel) => panel.hasAttribute("data-inactive"))).toEqual(
      panels.map((_, at) => at > 0),
    );
    const rows = [...browser.querySelectorAll<HTMLAnchorElement>(":scope>nav a[data-file]")];
    expect(
      Object.fromEntries(rows.map((row) => [row.dataset.file, row.getAttribute("href")])),
    ).toEqual(
      Object.fromEntries(panels.map((panel) => [panel.getAttribute("data-path"), `#${panel.id}`])),
    );
  }
  // The script goes in once, exactly as `scripts` holds it, so a host's CSP can hash it.
  const inline = [...html.matchAll(/<script>(.*?)<\/script>/gs)].map(([, body]) => body);
  expect(inline).toEqual(scripts);
});
