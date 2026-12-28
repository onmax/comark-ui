import { createHtmlRenderer } from "@comark/html";
import { expect, type Page, test } from "@playwright/test";
import { comarkHtmlBundle } from "../packages/ui/test/comark-html-bundle.ts";
import zoom, { components } from "../packages/zoom/src/html.ts";
// The build, since the scripts it holds are the ones a page gets.
import tabs, { components as tabsComponents } from "../packages/tabs/dist/html.mjs";
import { fixture } from "./helpers.ts";

let bundle: string;
test.beforeAll(async () => {
  bundle = await comarkHtmlBundle();
});

type Test = {
  ComarkHtmlTest: {
    mount: (
      renderer: string,
      target: HTMLElement,
      html: string,
      tag?: string,
    ) => (next: string, tag?: string) => void;
  };
  update: (next: string, tag?: string) => void;
  runs?: number;
};

async function mount(page: Page, renderer: string, html: string, tag?: string) {
  await page.route("**/comark-html-test.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: bundle }),
  );
  await page.addScriptTag({ url: "/comark-html-test.js" });
  await page.evaluate(
    ({ renderer, html, tag }) => {
      const app = window as unknown as Test;
      app.update = app.ComarkHtmlTest.mount(renderer, document.querySelector("main")!, html, tag);
    },
    { renderer, html, tag },
  );
}

const update = (page: Page, next: string, tag?: string) =>
  page.evaluate(({ next, tag }) => (window as unknown as Test).update(next, tag), { next, tag });
const runs = (page: Page) => page.evaluate(() => (window as unknown as Test).runs);

const count = "<p>Counted</p><script>window.runs = (window.runs ?? 0) + 1</script>";

for (const renderer of ["react", "svelte"]) {
  test(`${renderer} ComarkHtml runs the scripts in its HTML once, and again when the HTML or tag changes`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await fixture(page, "");
    await mount(page, renderer, count);
    await expect(page.locator("main > div > p")).toHaveText("Counted");
    await expect.poll(() => runs(page)).toBe(1);

    await update(page, count.replace("Counted", "Replaced"));
    await expect(page.locator("main > div > p")).toHaveText("Replaced");
    await expect.poll(() => runs(page)).toBe(2);

    await update(page, count.replace("Counted", "Replaced"), "section");
    await expect(page.locator("main > section > p")).toHaveText("Replaced");
    await expect.poll(() => runs(page)).toBe(3);
    expect(errors).toEqual([]);
  });

  test(`${renderer} ComarkHtml renders the tag it's given`, async ({ page }) => {
    await fixture(page, "");
    await mount(page, renderer, "<b>Inline</b>", "span");
    await expect(page.locator("main > span > b")).toHaveText("Inline");
  });

  test(`${renderer} ComarkHtml preserves script nonces under an HTTP CSP, and a zoomable image zooms`, async ({
    page,
  }) => {
    const nonce = "comark-html-test-nonce";
    await page.route("**/fixture/", (route) =>
      route.fulfill({
        contentType: "text/html",
        headers: { "Content-Security-Policy": `script-src 'self' 'nonce-${nonce}'` },
        body: "<!doctype html><main></main>",
      }),
    );
    await page.goto("/fixture/");
    const render = createHtmlRenderer({ plugins: [zoom()], components });
    const rendered = await render("![Office correlations dashboard](/dashboard.png)");
    const html = (count + rendered).replaceAll("<script>", `<script nonce="${nonce}">`);
    await mount(page, renderer, html);
    await expect.poll(() => runs(page)).toBe(1);
    const script = page.locator("main script").first();
    expect(await script.getAttribute("nonce")).toBe("");
    expect(await script.evaluate((element: HTMLScriptElement) => element.nonce)).toBe(nonce);

    await update(page, html.replace("Counted", "Replaced"));
    await expect.poll(() => runs(page)).toBe(2);
    await page.locator("main img[data-zoom]").click();
    await expect(page.locator(".cz-dialog")).toBeVisible();
  });

  test(`${renderer} ComarkHtml parses a block's script once per page, and later copies still start their blocks`, async ({
    page,
  }) => {
    await fixture(page, "");
    const render = createHtmlRenderer({ plugins: [tabs()], components: tabsComponents });
    const group = (name: string) =>
      render(
        `::tabs{sync="pm"}\n:::tabs-item{label="pnpm"}\n${name} one\n:::\n:::tabs-item{label="npm"}\n${name} two\n:::\n::`,
      );
    const [first, second] = [await group("First"), await group("Second")];
    expect(first).toContain("<script>");
    await mount(page, renderer, count + first);
    await expect.poll(() => runs(page)).toBe(1);
    const users = () =>
      page.evaluate(
        () => (window as unknown as { __comarkTabs?: { users: number } }).__comarkTabs?.users,
      );
    expect(await users()).toBe(1);
    await page.getByRole("tab", { name: "npm", exact: true }).click();
    await expect(page.getByText("First two")).toBeVisible();

    const added = page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let scripts = 0;
          new MutationObserver((records) => {
            for (const { addedNodes, removedNodes } of records)
              if (removedNodes.length && addedNodes[0]?.nodeName === "SCRIPT") scripts++;
          }).observe(document.querySelector("main")!, { childList: true, subtree: true });
          setTimeout(() => resolve(scripts), 300);
        }),
    );
    await update(page, count + second);
    // The page's own script ran again; the tabs script only looked for the new tabs, which take the kept choice.
    await expect.poll(() => runs(page)).toBe(2);
    await expect.poll(users).toBe(2);
    expect(await added).toBe(1);
    await expect(page.getByText("Second two")).toBeVisible();
    await expect(page.getByText("Second one")).toBeHidden();
  });
}
