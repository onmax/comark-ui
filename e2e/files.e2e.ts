import { createHtmlRenderer } from "@comark/html";
import { expect, test } from "@playwright/test";
import files, { components } from "../packages/files/src/html.ts";
import { typesetCss } from "../packages/ui/src/typeset-css.ts";
import { fixture } from "./helpers.ts";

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
    const heading = cfs.querySelector(".cfs-heading")!.getBoundingClientRect();
    const count = cfs.querySelector(".cfs-count")!.getBoundingClientRect();
    const tree = cfs.querySelector(".cfs-tree")!.getBoundingClientRect();
    const panel = cfs.querySelector(".cfs-panel:not([data-inactive])")!;
    const panelBox = panel.getBoundingClientRect();
    const bg = (el: Element) => getComputedStyle(el).backgroundColor;
    return {
      mainWidth: main.width,
      mainCenter: main.left + main.width / 2,
      width: box.width,
      center: box.left + box.width / 2,
      headingLeft: heading.left,
      headingRight: heading.right,
      countLeft: count.left,
      boxLeft: box.left,
      treeWidth: tree.width,
      panelHeight: panelBox.height,
      cfsBg: bg(cfs),
      treeBg: bg(cfs.querySelector(".cfs-tree")!),
      panelBg: bg(panel),
    };
  });

  expect(layout.width).toBeCloseTo(72 * 16, 0);
  expect(layout.center).toBeCloseTo(layout.mainCenter, 0);
  expect(layout.headingLeft).toBeCloseTo(layout.boxLeft, 0);
  expect(layout.countLeft - layout.headingRight).toBeCloseTo(8, 1);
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

const navigation = [
  "::files",
  "```md [a.md]",
  "# First file",
  "",
  longBody,
  "```",
  `\`\`\`md [${"a-very-long-directory/".repeat(6)}b.md]`,
  "# Second file",
  "",
  "[Jump](#target)",
  "",
  longBody,
  "",
  "## Target",
  "",
  longBody,
  "```",
  "::",
].join("\n");

const navigationStyles = "main{width:46rem;margin:auto;padding-block:4rem}";
const renderNavigation = async () => `<style>${typesetCss}</style>${await render(navigation)}`;

test("switching files from the sticky tree shows the beginning of the new file", async ({
  page,
}) => {
  await fixture(page, await renderNavigation(), navigationStyles);
  await page.evaluate(() => window.scrollTo(0, 1200));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(800);

  await page.getByRole("link", { name: "b.md" }).click();
  const second = page.getByRole("heading", { name: "Second file" });
  await expect(second).toBeInViewport();
  const positions = await second.evaluate((heading) => ({
    heading: heading.getBoundingClientRect().top,
    header: heading.closest(".cfs-panel")!.querySelector(".cfs-head")!.getBoundingClientRect()
      .bottom,
  }));
  expect(positions.heading).toBeGreaterThanOrEqual(positions.header);
});

test("preview fragments land below a wrapped sticky file header", async ({ page }) => {
  await fixture(page, await renderNavigation(), navigationStyles);
  await page.getByRole("link", { name: "b.md" }).click();
  const panel = page.locator(".cfs-panel:not([data-inactive])");
  expect((await panel.locator(".cfs-path").boundingBox())!.height).toBeGreaterThan(24);

  const jump = panel.getByRole("link", { name: "Jump" });
  const fragment = (await jump.getAttribute("href"))!;
  await jump.click();
  await expect(page).toHaveURL((url) => url.hash === fragment);
  const target = panel.getByRole("heading", { name: "Target" });
  await expect(target).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      target.evaluate((heading) => {
        const header = heading.closest(".cfs-panel")!.querySelector(".cfs-head")!;
        return heading.getBoundingClientRect().top - header.getBoundingClientRect().bottom;
      }),
    )
    .toBeGreaterThanOrEqual(0);
});
