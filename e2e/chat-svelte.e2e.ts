import { expect, test } from "@playwright/test";
import { mixed } from "../packages/chat/test/fixtures/parts.ts";
import { svelte, svelteBundle } from "../packages/chat/test/svelte-render.ts";

let client: string;
test.beforeAll(async () => {
  client = await svelteBundle("./fixtures/svelte-client.ts", "client");
});

// A snippet gets the default as a snippet of its own, so the server and the browser must draw both the same way:
// a mismatch makes Svelte throw the server's elements away and mount new ones.
for (const [fixture, kept, shown] of [
  ["Files", ".mine-image, a.cht-file, .cht-step", ["Two files.", "r.pdf", "read file"]],
  ["Part", "i, img.cht-image, a.cht-file, .cht-step b", ["text", "r.pdf", "tool-read_file"]],
] as const)
  test(`the Svelte ${fixture} overrides hydrate their server render`, async ({ page }) => {
    const warnings: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "warning" || message.type() === "error") warnings.push(message.text());
    });
    page.on("pageerror", (error) => warnings.push(error.message));
    const html = await svelte(mixed, fixture);
    await page.setContent(`<!doctype html><meta charset=utf-8><body><main>${html}</main></body>`);
    const count = await page.locator(kept).count();
    expect(count).toBeGreaterThanOrEqual(3);
    await page.evaluate((selector) => {
      for (const element of document.querySelectorAll(selector))
        element.setAttribute("data-from-server", "");
    }, kept);
    await page.addScriptTag({ content: client });
    await page.evaluate(
      ([name, parts]) => {
        const app = window as unknown as {
          fixture: { hydrateFixture: (name: string, target: Element, parts: unknown) => void };
        };
        app.fixture.hydrateFixture(name, document.querySelector("main")!, JSON.parse(parts));
      },
      [fixture, JSON.stringify(mixed)] as const,
    );
    // The styles arrive on mount, so they show that the component is running.
    await expect(page.locator("style[data-comark-chat]")).toHaveCount(1);
    await expect(page.locator(".cht")).toHaveCount(1);
    await expect(page.locator(`:is(${kept})[data-from-server]`)).toHaveCount(count);
    await expect(page.locator(`:is(${kept}):not([data-from-server])`)).toHaveCount(0);
    for (const text of shown) await expect(page.locator(".cht")).toContainText(text);
    expect(warnings).toEqual([]);
  });

test("a Svelte fold mounts its body when it first opens", async ({ page }) => {
  await page.setContent("<!doctype html><meta charset=utf-8><body><main></main></body>");
  await page.addScriptTag({ content: client });
  await page.evaluate((parts) => {
    const app = window as unknown as {
      fixture: { mountParts: (target: Element, parts: unknown) => void };
    };
    app.fixture.mountParts(document.querySelector("main")!, JSON.parse(parts));
  }, JSON.stringify(mixed));
  await expect(page.locator("details")).toHaveCount(1);
  await expect(page.locator("pre")).toHaveCount(0);
  await page.locator("summary").click();
  await expect(page.locator("pre").last()).toHaveText("ok");
  await expect(page.locator("pre").last()).toBeVisible();
});

test("a Svelte fold opened before hydration keeps its body", async ({ page }) => {
  const html = await svelte(mixed, "Files");
  await page.setContent(`<!doctype html><meta charset=utf-8><body><main>${html}</main></body>`);
  await page.locator("summary").click();
  await page.addScriptTag({ content: client });
  await page.evaluate((parts) => {
    const app = window as unknown as {
      fixture: { hydrateFixture: (name: string, target: Element, parts: unknown) => void };
    };
    app.fixture.hydrateFixture("Files", document.querySelector("main")!, JSON.parse(parts));
  }, JSON.stringify(mixed));
  await expect(page.locator("style[data-comark-chat]")).toHaveCount(1);
  await expect(page.locator("details")).toHaveAttribute("open", "");
  await expect(page.locator("pre").last()).toBeVisible();
});
