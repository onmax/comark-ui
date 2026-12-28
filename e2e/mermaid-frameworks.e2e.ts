import { expect, test } from "@playwright/test";
import { mermaidApp } from "../packages/ui/test/mermaid-app.ts";
import { mermaidBundle } from "../packages/ui/test/mermaid-bundle.ts";
import { type App, openApp } from "./mermaid-app.ts";

let bundle: string;
test.beforeAll(async () => {
  bundle = await mermaidBundle();
});

const small = "flowchart TD\n A --> B";
const long =
  "flowchart LR\n A[Module] --> B[Templates stored here] --> C[Generate application templates] --> D[Load generated files]";

for (const renderer of ["react", "vue", "svelte"]) {
  test(`${renderer} keeps Mermaid widths and copy controls working on mount and update`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.setContent(
      '<main style="width:46rem;margin:auto;--comark-wide-start:calc((100vw - 100%) / 2 - 1.5rem);--comark-wide-end:calc((100vw - 100%) / 2 - 1.5rem)"></main>',
    );
    await page.addScriptTag({ content: bundle });
    expect(errors).toEqual([]);
    await page.evaluate(
      ({ renderer, small }) => {
        const app = window as unknown as {
          MermaidTest: {
            diagram: (
              renderer: string,
              target: HTMLElement,
              content: string,
            ) => (next: string) => void;
          };
          updateDiagram: (next: string) => void;
        };
        app.updateDiagram = app.MermaidTest.diagram(
          renderer,
          document.querySelector("main")!,
          small,
        );
      },
      { renderer, small },
    );

    const card = page.locator(".cmm");
    const sizes = () =>
      card.evaluate((card) => {
        const svg = card.querySelector("svg")!;
        return {
          natural: Number(svg.getAttribute("width")),
          svg: svg.getBoundingClientRect().width,
          card: card.getBoundingClientRect().width,
          column: card.parentElement!.getBoundingClientRect().width,
          width: (card as HTMLElement).style.getPropertyValue("--cmm-svg"),
        };
      });
    await expect(card).toHaveAttribute("data-wide", "");
    const initial = await sizes();
    expect(initial.natural).toBeLessThan(28 * 16);
    expect(initial.svg).toBeCloseTo(initial.natural, 0);
    expect(initial.width).toBe(`${Math.ceil(initial.natural)}px`);

    await page.evaluate((next) => {
      (window as unknown as { updateDiagram: (next: string) => void }).updateDiagram(next);
    }, long);
    await expect.poll(async () => (await sizes()).card).toBeGreaterThan(initial.column);
    const updated = await sizes();
    expect(updated.width).toBe(`${Math.ceil(updated.natural)}px`);
    expect(updated.svg).toBeCloseTo(updated.natural, 0);
    await expect(page.locator("style[data-comark-mermaid]")).toHaveCount(1);

    // The blank page has no clipboard; both buttons must offer their fallback after an update.
    await card.getByRole("button", { name: "Copy source" }).click();
    await expect(card.locator(".cmm-markdown")).toHaveText(`\`\`\`mermaid\n${long}\n\`\`\``);
    await card.getByRole("button", { name: "Copy image" }).click();
    await expect(card.getByRole("link", { name: "Open PNG" })).toHaveAttribute("href", /^blob:/);

    await page.evaluate((next) => {
      (window as unknown as { updateDiagram: (next: string) => void }).updateDiagram(next);
    }, "flowchart LR\n A -->");
    await expect(card.locator(".pele-diagram")).toHaveAttribute("data-error", /.+/);
    await expect(card).not.toHaveAttribute("data-wide");
    expect(await card.evaluate((node) => node.style.getPropertyValue("--cmm-svg"))).toBe("");
    expect(await card.evaluate((node) => node.getBoundingClientRect().width)).toBeCloseTo(
      initial.column,
      0,
    );

    await page.evaluate((next) => {
      (window as unknown as { updateDiagram: (next: string) => void }).updateDiagram(next);
    }, small);
    await expect(card.locator(".pele-diagram")).not.toHaveAttribute("data-error");
    await expect(card).toHaveAttribute("data-wide", "");
    expect((await sizes()).width).toBe(initial.width);
    expect(errors).toEqual([]);
  });
}

for (const renderer of ["react", "vue", "svelte"]) {
  test(`${renderer} sizes only its own diagram`, async ({ page }) => {
    await page.setContent("<main></main><section></section>");
    await page.addScriptTag({ content: bundle });
    const mount = (selector: string) =>
      page.evaluate(
        ({ renderer, selector, small }) => {
          const app = window as unknown as {
            MermaidTest: {
              diagram: (renderer: string, target: Element, content: string) => unknown;
            };
          };
          app.MermaidTest.diagram(renderer, document.querySelector(selector)!, small);
        },
        { renderer, selector, small },
      );
    await mount("main");
    await expect(page.locator("main .cmm")).toHaveAttribute("data-wide", "");
    // Sizing the first card again would put its width back.
    await page.locator("main .cmm").evaluate((card) => card.removeAttribute("data-wide"));
    await mount("section");
    await expect(page.locator("section .cmm")).toHaveAttribute("data-wide", "");
    await expect(page.locator("main .cmm")).not.toHaveAttribute("data-wide");
  });
}

// Pele loads when a document has a diagram, so the card shows its source until it has.
test.describe("while Pele loads", () => {
  let app: Awaited<ReturnType<typeof mermaidApp>>;
  test.beforeAll(async () => {
    app = await mermaidApp();
  });

  test("svelte shows the latest source when Pele fails after the content changed", async ({
    page,
  }) => {
    const control = await openApp(page, app, "");
    const release = control.hold();
    control.dropped = true;
    await page.evaluate(
      (small) =>
        (window as unknown as App).app.svelte(document.querySelector("#root")!, small, false),
      small,
    );
    await expect(page.locator(".pele-source")).toHaveText(small);
    await page.evaluate((long) => (window as unknown as App).app.updateSvelte(long), long);
    await expect(page.locator(".pele-source")).toHaveText(long);
    release();
    await expect.poll(() => control.requests).toBe(1);
    await page.waitForTimeout(250);
    await expect(page.locator(".pele-source")).toHaveText(long);
    await expect(page.locator(".cmm")).toHaveAttribute("data-source", long);
  });

  for (const renderer of ["react", "svelte"] as const) {
    test(`${renderer} shows the source in the card and then draws it`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const control = await openApp(page, app, "");
      const release = control.hold();
      await page.evaluate(
        ([renderer, small]) =>
          (window as unknown as App).app[renderer](document.querySelector("#root")!, small, false),
        [renderer, small] as const,
      );
      const card = page.locator(".cmm");
      await expect(card.locator(".pele-source")).toHaveText(small);
      await expect(card).toHaveAttribute("data-source", small);
      await expect(card.getByRole("button", { name: "Copy source" })).toBeAttached();
      // Nothing to copy yet, so the image button isn't offered.
      await expect(card.getByRole("button", { name: "Copy image" })).toBeHidden();
      expect(control.requests).toBe(1);
      release();
      await expect(card.locator("svg").first()).toBeVisible();
      await expect(card.locator(".pele-source")).toHaveCount(0);
      await expect(card).toHaveAttribute("data-wide", "");
      expect(errors).toEqual([]);
    });

    test(`${renderer} keeps the source readable when Pele doesn't arrive, and asks again for the next diagram`, async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const control = await openApp(page, app, "");
      control.dropped = true;
      const show = (target: string, content: string) =>
        page.evaluate(
          ([renderer, target, content]) =>
            (window as unknown as App).app[renderer](
              document.querySelector(target)!,
              content!,
              false,
            ),
          [renderer, target, content] as const,
        );
      await page.evaluate(() =>
        document.body.insertAdjacentHTML(
          "beforeend",
          '<div id="first"></div><div id="second"></div>',
        ),
      );
      await show("#first", small);
      await expect.poll(() => control.requests).toBe(1);
      await expect(page.locator("#first .pele-source")).toHaveText(small);
      await expect(page.locator("#first .cmm-bar")).toBeAttached();
      // The failure stays the first diagram's; it doesn't break the page.
      await page.waitForTimeout(250);
      await expect(page.locator("#first .pele-source")).toHaveText(small);

      control.dropped = false;
      await show("#second", long);
      await expect(page.locator("#second svg").first()).toBeVisible();
      expect(control.requests).toBe(2);
      expect(errors).toEqual([]);
    });
  }
});
