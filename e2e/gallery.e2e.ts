import { expect, test } from "@playwright/test";
import { render } from "./carousel-fixture.ts";
import { fixture } from "./helpers.ts";

// The images come from the test server, so the page is served rather than set.
const open = async (
  page: import("@playwright/test").Page,
  markdown: string,
  { width, script = true }: { width: string; script?: boolean },
) => {
  let html = await render(markdown);
  if (!script) html = html.replace(/<script>[\s\S]*?<\/script>/g, "");
  await page.unroute("**/fixture/");
  await fixture(page, html, `main{width:${width};margin:2rem auto 0 2rem}`);
};

const six = [
  '![The filter toolbar wrapping onto two rows](/before.png "Before: the toolbar wraps")',
  "![The filter toolbar on one row](/after.png)\n**After:** one row at any width.",
  "![The office dashboard](/dashboard.png)",
  "![A second view of the toolbar](/before.png)\nPlain caption.",
  "![A second view of the result](/after.png)",
  "![A second view of the dashboard](/dashboard.png)",
].join("\n\n");
const gallery = `::gallery{columns=3}\n${six}\n::`;

const columnsOf = (page: import("@playwright/test").Page) =>
  page
    .locator(".cc-cell")
    .evaluateAll((cells) => new Set(cells.map((cell) => cell.getBoundingClientRect().left)).size);

test("a wide gallery lays its cells in the asked columns, with the caption under the image", async ({
  page,
}) => {
  await open(page, gallery, { width: "735px" });
  await expect(page.locator(".cc-cell")).toHaveCount(6);
  expect(await columnsOf(page)).toBe(3);
  const cell = page.locator(".cc-cell").nth(1);
  const [image, caption] = await Promise.all([
    cell.locator("img").boundingBox(),
    cell.locator("figcaption").boundingBox(),
  ]);
  expect(caption!.y).toBeGreaterThanOrEqual(image!.y + image!.height);
  expect(caption!.x).toBeCloseTo(image!.x, 0);
  // Every image has the same shape, cropped to it.
  const shapes = await page
    .locator(".cc-cell img")
    .evaluateAll((images) =>
      images.map((img) => Math.round((img.clientWidth / img.clientHeight) * 100)),
    );
  expect(new Set(shapes)).toEqual(new Set([133]));
});

test("the columns drop when the container is narrow, whatever the window", async ({ page }) => {
  await open(page, gallery, { width: "735px" });
  expect(await columnsOf(page)).toBe(3);
  await open(page, gallery, { width: "400px" });
  expect(await columnsOf(page)).toBe(2);
  await open(page, gallery, { width: "260px" });
  expect(await columnsOf(page)).toBe(1);
  await open(page, `::gallery{columns=6}\n${six}\n::`, { width: "1400px" });
  expect(await columnsOf(page)).toBe(6);
});

test("a click opens the image in the zoomed view, which pages through the gallery's images", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, gallery, { width: "735px" });
  await page.locator(".cc-cell img").nth(1).click();
  const dialog = page.locator(".cz-dialog");
  await expect(dialog).toBeVisible();
  // The caption names the zoomed view; inside the copy it would grow with the photo.
  await expect(dialog.locator(".cz-title")).toHaveText("After: one row at any width.");
  await expect(dialog.locator(".cz-stage figcaption")).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(dialog.locator(".cz-stage img")).toHaveAttribute("alt", "The office dashboard");
  // The zoomed copy shows the whole image, not the crop.
  const shape = await dialog
    .locator(".cz-stage img")
    .evaluate(
      (img) => (img as HTMLImageElement).clientWidth / (img as HTMLImageElement).clientHeight,
    );
  expect(shape).not.toBeCloseTo(4 / 3, 1);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".cc-cell img").nth(1)).toBeFocused();
});

test("a cell opens from the keyboard", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, gallery, { width: "735px" });
  await page.locator(".cc-cell img").first().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".cz-dialog")).toBeVisible();
});

test("a long caption wraps in the zoom header on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const caption =
    "The filter toolbar wraps onto two rows when the search field is open. The action buttons remain visible on the right.";
  await open(page, `::gallery\n![Before](/before.png)\n${caption}\n\n![After](/after.png)\n::`, {
    width: "300px",
  });
  await page.locator(".cc-cell img").first().click();
  const dialog = page.locator(".cz-dialog");
  const title = dialog.locator(".cz-title");
  await expect(title).toHaveText(caption);
  expect(
    await title.evaluate((node) => ({
      wraps: node.clientHeight > parseFloat(getComputedStyle(node).lineHeight),
      fits: node.scrollWidth <= node.clientWidth && node.scrollHeight <= node.clientHeight,
    })),
  ).toEqual({ wraps: true, fits: true });
  await expect(dialog.locator(".cz-stage figcaption")).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(title).not.toHaveAttribute("data-zoom-caption");
});

test("host CSS overrides a zoomed image's radius", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await fixture(
    page,
    await render("![Before](/before.png)"),
    "main{width:300px}.cz-item > img{border-radius:0}",
  );
  await page.locator("main img").click();
  await expect(page.locator(".cz-item > img")).toHaveCSS("border-radius", "0px");
});

test("a gallery reads without the script, and prints its cells whole", async ({ page }) => {
  await open(page, gallery, { width: "735px", script: false });
  expect(await columnsOf(page)).toBe(3);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".cc-cell").first()).toHaveCSS("break-inside", "avoid");
});
