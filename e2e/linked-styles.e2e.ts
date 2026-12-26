import { expect, type Page, test } from "@playwright/test";
import { build } from "vite";
import { styleMarker } from "../shared/styles.ts";

// An app that imports `style.css` has the styles in a `link` its bundler wrote, so the link has no `data-comark-<name>`.
// The components must still know the page has them, or each adds a second copy that restyles the whole page.
let bundle: string;
test.beforeAll(async () => {
  const result = await build({
    configFile: false,
    logLevel: "error",
    build: {
      write: false,
      minify: false,
      lib: {
        entry: new URL("./linked-styles.entry.ts", import.meta.url).pathname,
        formats: ["iife"],
        name: "Linked",
      },
    },
  });
  const { output } = (Array.isArray(result) ? result[0]! : result) as {
    output: { type: string; code?: string }[];
  };
  bundle = output.find((chunk) => chunk.type === "chunk")!.code!;
});

const sheet = "/linked-styles.css";
const rule = ".ctb{outline:1px solid red}";

// A table's own styles, as the page's sheet carries them, with or without the rule that says so.
const open = async (page: Page, { marker, delay }: { marker: boolean; delay?: Promise<void> }) => {
  await page.goto("/");
  await page.addScriptTag({ content: bundle });
  await page.route(`**${sheet}`, async (route) => {
    await delay;
    await route.fulfill({
      contentType: "text/css",
      body: rule + (marker ? styleMarker("table") + styleMarker("links") : ""),
    });
  });
  await page.evaluate((href) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    document.head.append(link);
    document.body.innerHTML = '<div class="ctb"></div>';
  }, sheet);
};
const mount = (page: Page) =>
  page.evaluate(() => {
    const linked = window as unknown as {
      Linked: { startTable: (css: string) => () => void; addLinksStyles: () => void };
    };
    const stop = linked.Linked.startTable("");
    linked.Linked.addLinksStyles();
    stop();
    return document.querySelectorAll("style[data-comark-table],style[data-comark-links]").length;
  });

test("a linked style.css keeps the components from adding their styles again", async ({ page }) => {
  await open(page, { marker: true });
  await page.waitForFunction(() => document.styleSheets.length === 1);
  expect(await mount(page)).toBe(0);
});

test("with a linked style.css, a component that mounts doesn't search the page for its styles", async ({
  page,
}) => {
  await open(page, { marker: true });
  await page.waitForFunction(() => document.styleSheets.length === 1);
  // No `style` is ever added, so that search would scan the whole page for each of a page's many links and chips.
  const searches = await page.evaluate(() => {
    let count = 0;
    const search = document.querySelector.bind(document);
    document.querySelector = ((selector: string) => {
      count++;
      return search(selector);
    }) as typeof document.querySelector;
    const linked = window as unknown as { Linked: { addLinksStyles: () => void } };
    for (let i = 0; i < 100; i++) linked.Linked.addLinksStyles();
    Reflect.deleteProperty(document, "querySelector");
    return count;
  });
  expect(searches).toBe(0);
});

test("a page with no style.css gets one copy of each package's styles", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ content: bundle });
  expect(await mount(page)).toBe(2);
});

test("a sheet without the rule, or still loading, gets the styles added as before", async ({
  page,
}) => {
  await open(page, { marker: false });
  await page.waitForFunction(() => document.styleSheets.length === 1);
  expect(await mount(page)).toBe(2);

  let release = () => {};
  const loading = new Promise<void>((resolve) => (release = resolve));
  await open(page, { marker: true, delay: loading });
  expect(await mount(page)).toBe(2);
  release();
});
