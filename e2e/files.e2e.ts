import { createHtmlRenderer } from "@comark/html";
import { expect, test } from "@playwright/test";
import files, { components } from "../packages/files/src/html.ts";
import { typesetCss } from "../packages/ui/src/typeset-css.ts";

const render = createHtmlRenderer({ plugins: [files()], components });

const longBody = Array.from(
  { length: 45 },
  (_, i) => `Paragraph ${i + 1} of the prototype copy.`,
).join("\n\n");

const sample = [
  '::files{title="content/landing/ (Steps 1-7)"}',
  "````md [pages/homepage/prototype.md] # Step 7",
  "# Prototype: homepage",
  "",
  longBody,
  "````",
  "",
  "```md [research/data/competitor-reviews.md]",
  "# Competitor reviews",
  "",
  "Second file.",
  "```",
  "::",
].join("\n");

test("::files sits on the page, widens past the column, flows at full height, and keeps the tree sticky", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const html = await render(sample);
  const side = "calc((100vw - 100%) / 2 - 1.5rem)";
  await page.setContent(
    `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:rgb(245,245,244)}</style>` +
      `<main style="width:46rem;margin:0 auto;padding:2rem 0 20rem;--comark-wide-start:${side};--comark-wide-end:${side}">` +
      `<style>${typesetCss}</style>${html}</main>`,
  );
  await page.locator("html[data-browser-ready]").waitFor({ state: "attached" });

  const layout = await page.evaluate(() => {
    const main = document.querySelector("main")!.getBoundingClientRect();
    const cfs = document.querySelector(".cfs")!;
    const box = cfs.getBoundingClientRect();
    const tree = cfs.querySelector(".cfs-tree")!.getBoundingClientRect();
    const panel = cfs.querySelector(".cfs-panel:not([data-inactive])")!;
    const panelBox = panel.getBoundingClientRect();
    const bg = (el: Element) => getComputedStyle(el).backgroundColor;
    return {
      mainWidth: main.width,
      mainCenter: main.left + main.width / 2,
      width: box.width,
      center: box.left + box.width / 2,
      treeWidth: tree.width,
      panelHeight: panelBox.height,
      cfsBg: bg(cfs),
      treeBg: bg(cfs.querySelector(".cfs-tree")!),
      panelBg: bg(panel),
    };
  });

  expect(layout.width).toBeCloseTo(72 * 16, 0);
  expect(layout.center).toBeCloseTo(layout.mainCenter, 0);
  expect(layout.treeWidth).toBeCloseTo(16 * 16, 0);
  expect(layout.panelHeight).toBeGreaterThan(900);
  expect(layout.cfsBg).toBe("rgba(0, 0, 0, 0)");
  expect(layout.treeBg).toBe("rgba(0, 0, 0, 0)");
  expect(layout.panelBg).toBe("rgba(0, 0, 0, 0)");

  await page.evaluate(() => window.scrollTo(0, 600));
  const stuck = await page.evaluate(() => ({
    treeTop: document.querySelector(".cfs-tree")!.getBoundingClientRect().top,
    headTop: document
      .querySelector(".cfs-panel:not([data-inactive]) .cfs-head")!
      .getBoundingClientRect().top,
  }));
  expect(stuck.treeTop).toBeCloseTo(16, 1);
  expect(stuck.headTop).toBeCloseTo(0, 1);

  await page.emulateMedia({ media: "print" });
  const visibleInPrint = await page.evaluate(() =>
    [...document.querySelectorAll(".cfs-panel")].map(
      (panel) => getComputedStyle(panel).display !== "none",
    ),
  );
  expect(visibleInPrint).toEqual([true, true]);
});
