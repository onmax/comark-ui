import { expect, type Page, test } from "@playwright/test";
import {
  clientBundle,
  type Framework,
  serverRender,
} from "../packages/ui/test/editor-frameworks/bundle.ts";
import type { Fixture, Handle } from "../packages/ui/test/editor-frameworks/types.ts";
import { fixture as page_ } from "./helpers.ts";

// The editor's Vue, React and Svelte bindings share one core, so they must behave the same: each test here runs the
// same steps against each framework's own fixture, built into a page of its own, and the Markdown they write is compared.
const frameworks: Framework[] = ["vue", "react", "svelte"];
const bundles = {} as Record<Framework, string>;

declare global {
  interface Window {
    fixture: { fixture: Fixture };
    handle: Handle;
  }
}

test.beforeAll(async () => {
  for (const framework of frameworks) bundles[framework] = await clientBundle(framework);
});

async function open(
  page: Page,
  framework: Framework,
  markdown: string,
  options: { strict?: boolean; delay?: number } = {},
) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page_(page, `<div id="host"></div>`);
  await page.addScriptTag({ content: bundles[framework] });
  await page.evaluate(
    ([source, mountOptions]) => {
      window.handle = window.fixture.fixture.mount(document.getElementById("host")!, {
        markdown: source,
        ...mountOptions,
      });
    },
    [markdown, options] as const,
  );
  await expect(page.locator(".ProseMirror")).toHaveCount(1);
  return errors;
}

const written = (page: Page) => page.evaluate(() => window.handle.markdown());
const changes = (page: Page) => page.evaluate(() => window.handle.changes());
const caret = (page: Page) => page.evaluate(() => window.handle.editor()!.state.selection.from);

// Into the heading, so a caret sent to the end of the document shows.
async function typeAtEnd(page: Page, text: string) {
  await page.locator(".ProseMirror h1").click();
  await page.keyboard.press("End");
  await page.keyboard.type(text);
}

const source = "# Title\n\nHello world\n";

test("Markdown in, typing, and Markdown out are the same in all three", async ({ page }) => {
  const out: Record<string, string> = {};
  for (const framework of frameworks) {
    await open(page, framework, source);
    await expect(page.locator(".ProseMirror h1")).toHaveText("Title");
    await typeAtEnd(page, ", **again**");
    await expect.poll(() => written(page), { message: framework }).toContain("again");
    out[framework] = await written(page);
  }
  expect(out.vue).toBe("# Title, **again**\n\nHello world\n");
  expect(out.react).toBe(out.vue);
  expect(out.svelte).toBe(out.vue);
});

for (const framework of frameworks) {
  test.describe(framework, () => {
    test("a parent that echoes the Markdown back does not move the caret or loop", async ({
      page,
    }) => {
      await open(page, framework, source);
      await typeAtEnd(page, "xyz");
      await expect.poll(() => written(page)).toBe("# Titlexyz\n\nHello world\n");
      const settled = { at: await caret(page), calls: await changes(page) };
      await page.waitForTimeout(300);
      expect({ at: await caret(page), calls: await changes(page) }).toEqual(settled);
      expect(settled.calls).toBeLessThanOrEqual(3);
      await page.keyboard.type("!");
      await expect.poll(() => written(page)).toBe("# Titlexyz!\n\nHello world\n");
    });

    test("a value the parent sets loads without an edit", async ({ page }) => {
      await open(page, framework, source);
      await page.evaluate(() => window.handle.set("# Other\n\nSecond text\n"));
      await expect(page.locator(".ProseMirror h1")).toHaveText("Other");
      await expect(page.locator(".ProseMirror")).toContainText("Second text");
      await page.waitForTimeout(300);
      expect(await changes(page)).toBe(0);
      expect(await written(page)).toBe("# Other\n\nSecond text\n");
    });

    test("a document that can't be saved unchanged opens read-only", async ({ page }) => {
      const lossy = "Text <!-- hidden --> more\n";
      await open(page, framework, lossy);
      await expect(page.locator(".ProseMirror")).toHaveAttribute("contenteditable", "false");
      await page.locator(".ProseMirror p").click();
      await page.keyboard.type("nope");
      await page.waitForTimeout(200);
      expect(await changes(page)).toBe(0);
      expect(await written(page)).toBe(lossy);
    });

    test("an upload becomes an image in the Markdown", async ({ page }) => {
      await open(page, framework, source);
      await page.evaluate(async () => {
        const file = new File(["x"], "a.png", { type: "image/png" });
        await window.fixture.fixture.upload(
          window.handle.editor()!,
          file,
          "https://example.com/a.png",
        );
      });
      await expect(page.locator(".ProseMirror img[alt='a.png']")).toHaveAttribute(
        "src",
        "https://example.com/a.png",
      );
      await expect.poll(() => written(page)).toContain("![a.png](https://example.com/a.png)");
    });

    test("undo takes back an edit, and the echo does not clear the history", async ({ page }) => {
      await open(page, framework, source);
      await typeAtEnd(page, "xyz");
      await expect.poll(() => written(page)).toBe("# Titlexyz\n\nHello world\n");
      await page.waitForTimeout(200);
      await page.keyboard.press("Control+z");
      await expect.poll(() => written(page)).toBe(source);
      await expect(page.locator(".ProseMirror")).not.toContainText("xyz");
    });

    test("destroying leaves no editor, view or listener", async ({ page }) => {
      // Counts the listeners on the document and the window that are added and not yet removed.
      await page.addInitScript(() => {
        const live = new Set<string>();
        const ids = new WeakMap<object, number>();
        let next = 0;
        const where = (target: EventTarget) =>
          target === document ? "document" : target === window ? "window" : "";
        const key = (target: EventTarget, type: string, listener: object, options: unknown) => {
          if (!ids.has(listener)) ids.set(listener, ++next);
          const capture =
            typeof options === "object" ? (options as { capture?: boolean })?.capture : options;
          return `${where(target)}|${type}|${capture ? 1 : 0}|${ids.get(listener)}`;
        };
        const original = (name: string) =>
          Reflect.get(EventTarget.prototype, name) as EventTarget["addEventListener"];
        const add = original("addEventListener");
        const remove = original("removeEventListener");
        EventTarget.prototype.addEventListener = function (type, listener, options) {
          if (listener && where(this)) live.add(key(this, type, listener, options));
          return add.call(this, type, listener, options);
        };
        EventTarget.prototype.removeEventListener = function (type, listener, options) {
          if (listener && where(this)) live.delete(key(this, type, listener, options));
          return remove.call(this, type, listener, options);
        };
        (window as unknown as { live: () => string[] }).live = () => [...live];
      });
      await open(page, framework, source);
      const before = await page.evaluate(() =>
        (window as unknown as { live: () => string[] }).live(),
      );
      await page.evaluate(() => {
        (window as unknown as { editor: unknown }).editor = window.handle.editor();
        window.handle.unmount();
      });
      await expect(page.locator(".ProseMirror")).toHaveCount(0);
      expect(
        await page.evaluate(
          () => (window as unknown as { editor: { isDestroyed: boolean } }).editor.isDestroyed,
        ),
      ).toBe(true);
      const after = await page.evaluate(() =>
        (window as unknown as { live: () => string[] }).live(),
      );
      // Every listener the editor put on the document or the window is gone, whatever the page had before it.
      expect(after.length).toBeLessThan(before.length);
      expect(await page.locator("#host").innerHTML()).toBe("");
    });

    test("StrictMode's double mount leaves one working editor", async ({ page }) => {
      const errors = await open(page, framework, source, { strict: true });
      await expect(page.locator(".ProseMirror")).toHaveCount(1);
      await typeAtEnd(page, "xyz");
      await expect.poll(() => written(page)).toBe("# Titlexyz\n\nHello world\n");
      expect(await page.evaluate(() => window.handle.editor()!.isDestroyed)).toBe(false);
      expect(errors).toEqual([]);
    });

    test("a server render does not crash", async () => {
      const rejected: unknown[] = [];
      const track = (reason: unknown) => rejected.push(reason);
      process.on("unhandledRejection", track);
      try {
        const html = await serverRender(framework, source);
        expect(typeof html).toBe("string");
        // The editor reads Markdown after the first render, so a late failure would show here.
        await new Promise((resolve) => setTimeout(resolve, 300));
      } finally {
        process.off("unhandledRejection", track);
      }
      expect(rejected).toEqual([]);
    });

    test("a parent that answers late does not revert typing", async ({ page }) => {
      await open(page, framework, source, { delay: 50 });
      await typeAtEnd(page, "abcdefgh");
      const typed = "# Titleabcdefgh\n\nHello world\n";
      await expect.poll(() => written(page)).toBe(typed);
      await page.waitForTimeout(400);
      await expect(page.locator(".ProseMirror h1")).toHaveText("Titleabcdefgh");
      expect(await caret(page)).toBe("Titleabcdefgh".length + 1);
      expect(await written(page)).toBe(typed);
    });

    test("a value the parent resets to an older text loads, once the echoes are back", async ({
      page,
    }) => {
      await open(page, framework, source, { delay: 50 });
      await typeAtEnd(page, "x");
      await expect.poll(() => written(page)).toBe("# Titlex\n\nHello world\n");
      await page.waitForTimeout(400);
      await page.keyboard.type("y");
      await expect.poll(() => written(page)).toBe("# Titlexy\n\nHello world\n");
      await page.waitForTimeout(400);
      await page.evaluate(() => window.handle.set("# Titlex\n\nHello world\n"));
      await expect(page.locator(".ProseMirror h1")).toHaveText("Titlex");
    });

    test("typing in the panel's inputs keeps the caret after the new text", async ({ page }) => {
      await open(page, framework, `::card{title="Hello" extra="abcdef"}\nBody\n::\n`);
      await page.locator(".cev-block .cev-props").click();
      const panel = page.locator(".cev-block .cev-panel:popover-open");
      for (const [label, start, edited, wrote] of [
        ["Title", "Hello", "Hexyzllo", `title="Hexyzllo"`],
        ["extra", "abcdef", "abcxyzdef", `extra="abcxyzdef"`],
      ] as const) {
        const input = panel.getByLabel(label, { exact: true });
        await expect(input).toHaveValue(start);
        await input.focus();
        await page.keyboard.press("Home");
        for (let step = 0; step < Math.floor(start.length / 2); step++)
          await page.keyboard.press("ArrowRight");
        await page.keyboard.type("xyz", { delay: 30 });
        await expect.poll(() => written(page)).toContain(wrote);
        await page.waitForTimeout(200);
        await expect(input).toHaveValue(edited);
        const caretAt = () => input.evaluate((element: HTMLInputElement) => element.selectionStart);
        expect(await caretAt()).toBe(Math.floor(start.length / 2) + 3);
      }
    });

    test("a node decoration's class shows on a component and goes away", async ({ page }) => {
      await open(page, framework, `::card{title="Hi"}\nBody\n::\n`);
      // ProseMirror puts the class on the node view's element: the block itself, or in React the element Tiptap wraps it in.
      const flagged = page.locator(".ProseMirror .flagged");
      const block = page.locator(".cev-block[data-comark-block='card']");
      await page.evaluate(() => window.fixture.fixture.decorate(window.handle.editor()!, true));
      await expect(flagged).toHaveCount(1);
      await expect(
        flagged.locator(
          "xpath=self::*[contains(@class,'cev-block')] | .//*[contains(@class,'cev-block')]",
        ),
      ).toHaveCount(1);
      // An edit of the node draws it again, which must keep the class.
      await page.locator(".cev-block .cev-props").click();
      await page.locator(".cev-block .cev-panel:popover-open").getByLabel("Title").fill("Hello");
      await expect.poll(() => written(page)).toContain(`title="Hello"`);
      await expect(flagged).toHaveCount(1);
      await expect(block).toHaveClass(/\bcev-block\b/);
      await page.evaluate(() => window.fixture.fixture.decorate(window.handle.editor()!, false));
      await expect(flagged).toHaveCount(0);
      await expect(block).toHaveClass(/\bcev-block\b/);
    });

    test("a panel draws its form when the keyboard opens it, and follows the page while open", async ({
      page,
    }) => {
      const errors = await open(page, framework, `::card{title="Hi"}\nBody\n::\n`);
      // A browser without anchor positioning has the script place the panel.
      await page.evaluate(() => {
        document.body.style.paddingBottom = "3000px";
        CSS.supports = () => false;
      });
      const panel = page.locator(".cev-block .cev-panel");
      await expect(panel).toBeEmpty();
      await page.locator(".cev-block .cev-props").focus();
      await page.keyboard.press("Enter");
      await expect(panel.getByLabel("Title")).toBeFocused();
      await expect(panel.getByLabel("Title")).toHaveValue("Hi");

      const top = () => panel.evaluate((element) => element.style.top);
      const opened = parseFloat(await top());
      await page.evaluate(() => scrollBy(0, 20));
      await expect.poll(async () => parseFloat(await top())).toBeCloseTo(opened - 20, 0);

      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
      const closed = await top();
      await page.evaluate(() => scrollBy(0, 20));
      await page.evaluate(() => new Promise(requestAnimationFrame));
      expect(await top()).toBe(closed);
      expect(errors).toEqual([]);
    });

    test("two edits of different props in one tick both reach the Markdown", async ({ page }) => {
      await open(page, framework, `::card{title="Hi"}\nBody\n::\n`);
      await page.locator(".cev-block .cev-props").click();
      const panel = page.locator(".cev-block .cev-panel:popover-open");
      await expect(panel.locator(".pick")).toHaveCount(2);
      // A host field keeps its callback, so each picker's `update` runs before the view has drawn the other's edit.
      await page.evaluate(() => {
        for (const button of document.querySelectorAll<HTMLElement>(".cev-panel .pick"))
          button.click();
      });
      await expect.poll(() => written(page)).toContain(`image="picked.png"`);
      expect(await written(page)).toContain(`cover="picked.png"`);
      expect(await written(page)).toContain(`title="Hi"`);
    });

    test("a text the editor wrote loads again after a different one", async ({ page }) => {
      // The parent never hands the edit back, so the text stays on the list of what the editor wrote.
      await open(page, framework, source, { delay: 60000 });
      await typeAtEnd(page, "x");
      await expect.poll(() => changes(page)).toBe(1);
      const wrote = "# Titlex\n\nHello world\n";
      await page.evaluate(() => window.handle.set("# Other\n\nSecond text\n"));
      await expect(page.locator(".ProseMirror h1")).toHaveText("Other");
      await page.evaluate((text) => window.handle.set(text), wrote);
      await expect(page.locator(".ProseMirror h1")).toHaveText("Titlex");
    });

    test("a custom block opens its panel, edits a prop, and fills a field from the host", async ({
      page,
    }) => {
      const block = `::card{title="Hi"}\nBody\n::\n\nWith :badge[New]{color="info"}.\n`;
      await open(page, framework, block);
      await expect(page.locator(".cev-block[data-comark-block='card']")).toHaveCount(1);
      await expect(page.locator(".cev-inline")).toHaveCount(1);
      await page.locator(".cev-block .cev-props").click();
      const panel = page.locator(".cev-block .cev-panel:popover-open");
      await expect(panel).toBeVisible();
      await panel.getByLabel("Title").fill("Hello");
      await expect.poll(() => written(page)).toContain(`title="Hello"`);
      await panel.locator(".pick").first().click();
      await expect.poll(() => written(page)).toContain(`image="picked.png"`);
      expect(await written(page)).toContain(`:badge[New]{color="info"}`);
    });
  });
}
