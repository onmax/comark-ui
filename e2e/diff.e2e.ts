import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { renderHtmlFromDocument } from "@comark/html";
import { parseMarkdown } from "comark";
import diffPlugin, { components } from "../packages/diff/src/html.ts";
import { typesetCss } from "../packages/ui/src/typeset-css.ts";

const file = "app/components/OrderSuggestions/Table.vue";
const change = (
  line = "",
  value = "8",
) => `::diff{file="${file}" label="Edit columns behind editMode" ${line}}
\`\`\`ts
const quantity = 4;
\`\`\`
\`\`\`ts
const quantity = ${value};
\`\`\`
::`;

// Prose hosts such as Drop use an unlayered typeset stylesheet with this opt-out.
const prose = `<style>
  body{margin:16px}
  .prose :where(table, td, del, figcaption):not(:where([data-not-typeset], [data-not-typeset] *)) { font:16px/1.5 serif }
  .prose :where(table):not(:where([data-not-typeset], [data-not-typeset] *)) { display:block;width:max-content;max-width:100%;overflow-x:auto }
  .prose :where(td):not(:where([data-not-typeset], [data-not-typeset] *)) { padding:12px 16px;border-top:1px solid }
  .prose :where(del):not(:where([data-not-typeset], [data-not-typeset] *)) { text-decoration:line-through }
</style>`;

test("a long pull link fits the closed mobile summary and can be focused", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  const href = "https://dev.azure.com/contoso/engineering/_git/platform/pullrequest/3842";
  const markdown = `::pull{title="Update dashboard" href="${href}"}
\`\`\`diff
--- a/dashboard.ts
+++ b/dashboard.ts
@@ -1 +1 @@
-old
+new
\`\`\`
::`;
  const parsed = await parseMarkdown(markdown, { plugins: [diffPlugin()] });
  const html = await renderHtmlFromDocument(parsed, { components });
  await page.setContent(`${prose}<main class="prose">${html}</main>`);

  const summary = page.locator(".cd-pull-head");
  const link = summary.getByRole("link", { name: href.replace("https://", "") });
  await expect(link).toHaveAttribute("href", href);
  await summary.focus();
  await page.keyboard.press("Tab");
  await expect(link).toBeFocused();
  for (const element of [summary.locator(".cd-title"), link, summary.locator(".cd-chevron")]) {
    const box = (await element.boundingBox())!;
    expect(box.width).toBeGreaterThan(0);
    expect(box.x + box.width).toBeLessThanOrEqual(359);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await expect(page.locator(".cd-pull")).not.toHaveAttribute("open");
});

test("pull rename headers fit on mobile and changed lines have accessible signs", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 600 });
  const folder = "packages/dashboard/src/components/settings/";
  const from = `${folder}NotificationPreferencesPanel.tsx`;
  const to = `${folder}PreferencesPanel.tsx`;
  const markdown = `::pull{open}
\`\`\`diff
diff --git a/${from} b/${to}
rename from ${from}
rename to ${to}
--- a/${from}
+++ b/${to}
@@ -1 +1 @@
-old
+new
\`\`\`
::`;
  const document = await parseMarkdown(markdown, { plugins: [diffPlugin()] });
  const html = await renderHtmlFromDocument(document, { components });
  await page.setContent(`${prose}<main class="prose">${html}</main>`);

  const head = page.locator(".cd-pull-file-head");
  expect(await head.evaluate((element) => element.scrollWidth)).toBe(
    await head.evaluate((element) => element.clientWidth),
  );
  for (const [label, sign] of [
    ["Removed line 1", "−"],
    ["Added line 1", "+"],
  ] as const) {
    const cell = page.getByRole("cell", { name: label, exact: true });
    await expect(cell.getByText(sign, { exact: true })).toBeVisible();
  }
});

test("pull gutter numbers and signs have readable contrast in both schemes", async ({ page }) => {
  const parsed = await parseMarkdown(
    `::pull{open}
\`\`\`diff
--- a/example.ts
+++ b/example.ts
@@ -1 +1 @@
-old
+new
\`\`\`
::`,
    { plugins: [diffPlugin()] },
  );
  const html = await renderHtmlFromDocument(parsed, { components });
  await page.setContent(`${prose}<main class="prose">${html}</main>`);

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    for (const label of ["Added line 1", "Removed line 1"]) {
      const cell = page.getByRole("cell", { name: label, exact: true });
      const contrast = await cell.evaluate((element) => {
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d")!;
        const luminance = (color: string) => {
          context.fillStyle = color;
          context.fillRect(0, 0, 1, 1);
          const channels = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => {
            const srgb = value / 255;
            return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
        };
        const style = getComputedStyle(element);
        const ink = luminance(style.color);
        const tint = luminance(style.backgroundColor);
        return (Math.max(ink, tint) + 0.05) / (Math.min(ink, tint) + 0.05);
      });
      expect(contrast, `${label} in ${colorScheme} mode`).toBeGreaterThanOrEqual(4.5);
    }
  }
});

const pull = `::pull
\`\`\`diff
--- a/dashboard.ts
+++ b/dashboard.ts
@@ -1 +1 @@
-old
+new
\`\`\`
::`;

for (const [selector, markdown] of [
  [".cd", change()],
  [".cd-pull", pull],
] as const) {
  test(`${selector} fills the column and grows into the space the page gives it`, async ({
    page,
  }) => {
    const parsed = await parseMarkdown(markdown, { plugins: [diffPlugin()] });
    const html = await renderHtmlFromDocument(parsed, { components });
    await page.setContent(`<main style="width:400px;margin-inline:160px;--comark-wide-start:120px;--comark-wide-end:40px">
      <style>${typesetCss}</style>${html}
    </main>`);

    const block = page.locator(selector);
    const column = (await page.locator("main").boundingBox())!;
    const ordinary = (await block.boundingBox())!;
    expect(ordinary.x).toBeCloseTo(column.x, 0);
    expect(ordinary.width).toBeCloseTo(column.width, 0);

    await block.evaluate((element) => element.setAttribute("data-wide", ""));
    const wide = (await block.boundingBox())!;
    expect(wide.x).toBeCloseTo(column.x - 120, 0);
    expect(wide.width).toBeCloseTo(column.width + 160, 0);
  });
}

test("diff rows fill the card inside prose, with or without line numbers", async ({ page }) => {
  for (const width of [360, 960]) {
    await page.setViewportSize({ width, height: 600 });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      for (const line of ["", "line=212"]) {
        const parsed = await parseMarkdown(change(line), { plugins: [diffPlugin()] });
        const html = await renderHtmlFromDocument(parsed, { components });
        await page.setContent(`${prose}<main class="prose">${html}</main>`);
        const dimensions = await page.locator(".cd").evaluate((figure) => {
          const scroll = figure.querySelector(".cd-scroll")!;
          const row = figure.querySelector(".cd-add")!;
          const cell = row.querySelector(".cd-line")!;
          return {
            scroll: scroll.clientWidth,
            row: row.getBoundingClientRect().width,
            padding: getComputedStyle(cell).paddingTop,
            decoration: getComputedStyle(figure.querySelector("del")!).textDecorationLine,
            overflow: document.documentElement.scrollWidth > innerWidth,
          };
        });
        expect(dimensions.row).toBeCloseTo(dimensions.scroll, 0);
        expect(dimensions.padding).toBe("0px");
        expect(dimensions.decoration).toBe("none");
        expect(dimensions.overflow).toBe(false);
      }
    }
  }
});

test("the diff groups its label and path and scrolls long code with the keyboard", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 600 });
  const parsed = await parseMarkdown(change("line=212", "1234567890".repeat(20)), {
    plugins: [diffPlugin()],
  });
  const html = await renderHtmlFromDocument(parsed, { components });
  await page.setContent(`${prose}<main class="prose">${html}</main>`);
  const label = await page.locator(".cd-label").boundingBox();
  const path = await page.locator(".cd-file").boundingBox();
  expect(path!.x).toBe(label!.x);
  expect(path!.y).toBeGreaterThanOrEqual(label!.y + label!.height);
  const counts = await page.locator(".cd-counts").boundingBox();
  expect(counts!.y).toBe(label!.y);
  expect(counts!.x + counts!.width).toBeLessThanOrEqual(344);
  const scroll = page.getByRole("region", { name: `Code changes in ${file}` });
  await scroll.focus();
  await expect(scroll).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => scroll.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a diff's counts stay readable when the page's theme and the system's disagree", async ({
  page,
}) => {
  const suggested = await renderHtmlFromDocument(
    await parseMarkdown(
      `::diff{line=212 label="Suggested change"}
\`\`\`ts [packages/zoom/src/client.ts]
function close() {
  dialog.close();
  history.back();
}
\`\`\`
\`\`\`ts
function close() {
  dialog.close();
  if (opened) history.back();
}
\`\`\`
::`,
      { plugins: [diffPlugin()] },
    ),
    { components },
  );
  // shadcn's neutral theme, set by class while the system says the opposite.
  const themes = {
    dark: "--background:#0a0a0a;--foreground:#fafafa;--accent:#262626",
    light: "--background:#fff;--foreground:#0a0a0a;--accent:#f5f5f5",
  };
  for (const [system, theme] of [
    ["light", themes.dark],
    ["dark", themes.light],
  ] as const) {
    await page.emulateMedia({ colorScheme: system });
    await page.setContent(`<style>main{${theme}}</style><main>${suggested}</main>`);
    const ratios = await page
      .locator(".cd")
      .first()
      .evaluate((figure) => {
        // Painting a color resolves color-mix() and transparency the way the page shows them.
        const canvas = document.createElement("canvas").getContext("2d")!;
        const paint = (color: string, under: string) => {
          canvas.fillStyle = under;
          canvas.fillRect(0, 0, 1, 1);
          canvas.fillStyle = color;
          canvas.fillRect(0, 0, 1, 1);
          return `rgb(${canvas.getImageData(0, 0, 1, 1).data.slice(0, 3).join(" ")})`;
        };
        const luminance = (color: string) =>
          [...paint(color, "#000").matchAll(/\d+/g)]
            .map(([channel]) => Number(channel) / 255)
            .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
            .reduce((sum, c, index) => sum + c * [0.2126, 0.7152, 0.0722][index]!, 0);
        const header = paint(
          getComputedStyle(figure.querySelector("figcaption")!).backgroundColor,
          getComputedStyle(figure).backgroundColor,
        );
        return [".cd-added", ".cd-removed"].map((selector) => {
          const [high, low] = [
            luminance(getComputedStyle(figure.querySelector(selector)!).color),
            luminance(header),
          ].sort((a, b) => b - a);
          return (high! + 0.05) / (low! + 0.05);
        });
      });
    for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(4.5);
  }
});

test.describe("a pull's scope as a file browser", () => {
  const source = readFileSync("packages/diff/test/fixtures/pull.md", "utf8");
  const render = async (markdown = source) =>
    renderHtmlFromDocument(await parseMarkdown(markdown, { plugins: [diffPlugin()] }), {
      components,
    });
  // The files of the first scope a reader sees.
  const shown = (page: Page) =>
    page
      .locator("#cd-scope-1x1 .cd-pull-file")
      .evaluateAll((files) =>
        files
          .filter((file) => file.checkVisibility())
          .map((file) => file.getAttribute("data-path")),
      );

  test("a row of the tree shows its file alone, and a reveal opens a hidden one", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.setContent(`${prose}<main class="prose">${await render()}</main>`);
    const selected = () =>
      page.evaluate(() => (window as unknown as { selected: unknown[] }).selected);
    await page.evaluate(() => {
      const heard: unknown[] = [];
      (window as unknown as { selected: unknown[] }).selected = heard;
      document.addEventListener("comark:select", (event) =>
        heard.push((event as CustomEvent).detail),
      );
    });
    expect(await shown(page)).toEqual(["src/upload.ts"]);

    const tree = page.getByRole("navigation", { name: "Files in Retry" });
    await tree.getByRole("link", { name: /retry\.ts/ }).click();
    expect(await shown(page)).toEqual(["src/retry.ts"]);
    await expect(tree.getByRole("link", { name: /retry\.ts/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // The other scope keeps its own file.
    await expect(page.locator("#cd-1xfile4")).toBeVisible();

    // A host's comment pin finds its line by the saved selector, then reveals it.
    const pin = page.locator("#cd-1xfile1 > div > table > tbody > tr:nth-of-type(5)");
    await expect(pin).toBeHidden();
    await pin.evaluate((row) => row.dispatchEvent(new Event("comark:reveal", { bubbles: true })));
    await expect(pin).toBeVisible();
    expect(await shown(page)).toEqual(["src/upload.ts"]);
    expect(await selected()).toEqual([
      { path: "src/retry.ts", id: "cd-1xfile2" },
      { path: "src/upload.ts", id: "cd-1xfile1" },
    ]);
  });

  test("a saved pin reveals a folded file even when it is already selected", async ({ page }) => {
    await page.setContent(
      `${prose}<main class="prose">${await render(source.replace(" open}", "}"))}</main>`,
    );

    const pull = page.locator(".cd-pull");
    const lockfile = page.locator("#cd-1xfile4");
    const pin = lockfile.locator(":scope > div > table > tbody > tr:nth-of-type(2)");
    const reveal = () =>
      pin.evaluate((row) => row.dispatchEvent(new Event("comark:reveal", { bubbles: true })));
    await expect(pull).toHaveJSProperty("open", false);
    await expect(lockfile).toHaveJSProperty("open", false);
    await expect(page.locator('a[data-file="pnpm-lock.yaml"]')).toHaveAttribute(
      "aria-current",
      "page",
    );
    await reveal();
    await expect(pin).toBeVisible();

    await lockfile.locator("summary").click();
    await page.getByRole("link", { name: /logo\.png/ }).click();
    await expect(pin).toBeHidden();
    await reveal();
    await expect(pin).toBeVisible();
    await expect(page.getByRole("link", { name: /pnpm-lock\.yaml/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  for (const activation of ["click", "keyboard"] as const) {
    test(`tree ${activation} brings the selected file header into view`, async ({ page }) => {
      const patch = ["first.ts", "second.ts"]
        .map((path) =>
          [
            `diff --git a/${path} b/${path}`,
            `--- a/${path}`,
            `+++ b/${path}`,
            "@@ -0,0 +1,200 @@",
            ...Array.from({ length: 200 }, (_, index) => `+// Line ${index + 1}`),
          ].join("\n"),
        )
        .join("\n");
      const markdown = `::pull{open}\n\`\`\`diff\n${patch}\n\`\`\`\n::`;
      await page.setViewportSize({ width: 1000, height: 800 });
      await page.setContent(`${prose}<main class="prose">${await render(markdown)}</main>`);
      await page.evaluate(() => window.scrollTo(0, 2000));
      await expect(page.locator("#cd-1xfile1 > summary")).not.toBeInViewport();

      const link = page.getByRole("link", { name: /second\.ts/ });
      await expect(link).toBeInViewport();
      if (activation === "click") await link.click();
      else {
        await link.evaluate((element) => element.focus({ preventScroll: true }));
        await page.keyboard.press("Enter");
      }
      await expect(link).toHaveAttribute("aria-current", "page");
      await expect(page.locator("#cd-1xfile2 > summary")).toBeInViewport();
    });
  }

  test("every file shows without the script and in print", async ({ browser, page }) => {
    const html = `${prose}<main class="prose">${await render()}</main>`;
    const all = ["src/upload.ts", "src/retry.ts", "src/new.ts"];
    const still = await browser.newPage({ javaScriptEnabled: false });
    await still.setContent(html);
    expect(await shown(still)).toEqual(all);
    await still.close();

    await page.setContent(html);
    expect(await shown(page)).toEqual(["src/upload.ts"]);
    await page.emulateMedia({ media: "print" });
    expect(await shown(page)).toEqual(all);
  });
});
