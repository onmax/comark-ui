import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import {
  clientBundle,
  serverRender,
  type Framework,
} from "../packages/ui/test/editor-frameworks/bundle.ts";
import type { Fixture, Handle, Source } from "../packages/ui/test/typeset-frameworks/types.ts";
import { fixture } from "./helpers.ts";

// Every document draws its text styles, but a page of many documents, such as a chat, must hold one stylesheet for
// them, not one 28 kB `<style>` each: the browser matches every element against all of them.
const frameworks: Framework[] = ["vue", "react", "svelte"];
const bundles = {} as Record<Framework, string>;

// The bundle's script sets `window.fixture`; the editor's suite types the same global, so this one is cast where used.
type Bundle = {
  fixture: { fixture: Fixture; hydrate(host: HTMLElement): Promise<void> };
  handle: Handle;
};

test.beforeAll(async () => {
  test.setTimeout(120_000);
  for (const framework of frameworks)
    bundles[framework] = await clientBundle(
      framework,
      fileURLToPath(
        new URL(`../packages/ui/test/typeset-frameworks/${framework}.ts`, import.meta.url),
      ),
    );
});

const document_ = (index: number): Source => ({
  markdown: `# Title ${index}\n\nBody ${index}`,
  typeset: true,
});

async function open(page: Page, framework: Framework, sources: Source[], shadow = false) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await fixture(page, `<div id="host"></div>`);
  await page.addScriptTag({ content: bundles[framework] });
  await page.evaluate(
    async ([documents, inShadow]) => {
      let target = document.getElementById("host")!;
      if (inShadow) {
        const inner = document.createElement("div");
        target.attachShadow({ mode: "open" }).append(inner);
        target = inner;
      }
      const host = window as unknown as Bundle;
      host.handle = await host.fixture.fixture.mount(target, documents);
    },
    [sources, shadow] as const,
  );
  return errors;
}

// The sheets adopted by the page or by the shadow root, and how many typeset `<style>` elements still hold the CSS.
const sheets = (page: Page, shadow = false) =>
  page.evaluate((inShadow) => {
    const root = inShadow ? document.getElementById("host")!.shadowRoot! : document;
    const styles = [...root.querySelectorAll("style[data-comark-typeset]")] as HTMLStyleElement[];
    return {
      adopted: root.adoptedStyleSheets.length,
      page: document.adoptedStyleSheets.length,
      styles: styles.length,
      withCss: styles.filter((style) => style.textContent).length,
    };
  }, shadow);

for (const framework of frameworks) {
  test.describe(framework, () => {
    test("many documents share one stylesheet and stay styled", async ({ page }) => {
      const errors = await open(
        page,
        framework,
        Array.from({ length: 12 }, (_, index) => document_(index)),
      );
      await expect(page.locator("h1")).toHaveCount(12);
      for (const heading of await page.locator("h1").all())
        await expect(heading).toHaveCSS("font-size", "28px");
      expect(await sheets(page)).toEqual({ adopted: 1, page: 1, styles: 12, withCss: 0 });
      expect(errors).toEqual([]);
    });

    test("the others stay styled when the first document unmounts", async ({ page }) => {
      await open(page, framework, [document_(0), document_(1), document_(2)]);
      await expect(page.locator("h1")).toHaveCount(3);
      await page.evaluate(() => (window as unknown as Bundle).handle.drop(0));
      await expect(page.locator("h1")).toHaveCount(2);
      for (const heading of await page.locator("h1").all())
        await expect(heading).toHaveCSS("font-size", "28px");
      expect(await sheets(page)).toMatchObject({ adopted: 1, styles: 2 });
    });

    test("a document without typeset stays plain beside styled ones", async ({ page }) => {
      await open(page, framework, [
        document_(0),
        { markdown: "# Plain", typeset: false },
        document_(2),
      ]);
      await expect(page.locator("h1")).toHaveCount(3);
      await expect(page.getByRole("heading", { name: "Plain" })).toHaveCSS("font-size", "32px");
      await expect(page.getByRole("heading", { name: "Title 0" })).toHaveCSS("font-size", "28px");
      await expect(page.getByRole("heading", { name: "Title 2" })).toHaveCSS("font-size", "28px");
    });

    test("a server render hydrates without a mismatch and then shares the sheet", async ({
      page,
    }) => {
      const entry = fileURLToPath(
        new URL(`../packages/ui/test/typeset-frameworks/hydrate/${framework}.ts`, import.meta.url),
      );
      const html = await serverRender(framework, "", entry);
      // Styled before any script runs.
      await fixture(page, `<div id="host">${html}</div>`);
      await expect(page.locator("h1").first()).toHaveCSS("font-size", "28px");
      expect((await sheets(page)).withCss).toBe(3);
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      page.on("console", (message) => {
        if (/Hydration (failed|\w+ mismatch)|hydration_mismatch|did not match/.test(message.text()))
          problems.push(message.text());
      });
      await page.addScriptTag({ content: await clientBundle(framework, entry) });
      await page.evaluate(() =>
        (window as unknown as Bundle).fixture.hydrate(document.getElementById("host")!),
      );
      await expect.poll(async () => (await sheets(page)).withCss).toBe(0);
      expect(await sheets(page)).toMatchObject({ adopted: 1, page: 1, styles: 3 });
      await expect(page.locator("h1").first()).toHaveCSS("font-size", "28px");
      expect(problems).toEqual([]);
    });

    test("a shadow root gets the sheet, not the page", async ({ page }) => {
      await open(page, framework, [document_(0), document_(1)], true);
      await expect(page.locator("h1")).toHaveCount(2);
      for (const heading of await page.locator("h1").all())
        await expect(heading).toHaveCSS("font-size", "28px");
      expect(await sheets(page, true)).toEqual({ adopted: 1, page: 0, styles: 2, withCss: 0 });
    });
  });
}
