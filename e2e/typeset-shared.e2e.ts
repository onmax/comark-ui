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
// them, not one 28 kB `<style>` each: the browser matches every element against all of them. The first document
// of a page keeps its `<style>`, since the move makes the browser style the whole page again. React's StrictMode mounts
// twice in development, and by the second time the others share the sheet, so there the first one moves too.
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

// How many documents of a page that mounts several keep their `<style>`.
const kept = (framework: Framework) => (framework === "react" ? 0 : 1);

// A second app on the page, with one document.
const mountBeside = (page: Page, source: Source) =>
  page.evaluate(async (document_) => {
    const host = document.createElement("div");
    document.getElementById("host")!.after(host);
    await (window as unknown as Bundle).fixture.fixture.mount(host, [document_]);
  }, source);

// Every computed style of every element, in document order.
const looks = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("#host section *:not(style)")].map((element) => {
      const style = getComputedStyle(element);
      return [...style]
        .sort()
        .map((name) => `${name}:${style.getPropertyValue(name)}`)
        .join(";");
    }),
  );

const hydrateEntry = (framework: Framework) =>
  fileURLToPath(
    new URL(`../packages/ui/test/typeset-frameworks/hydrate/${framework}.ts`, import.meta.url),
  );

// A server render of three documents in the page, then the framework hydrating it. `read` is taken before and after.
async function hydrate<T>(
  page: Page,
  framework: Framework,
  css = "",
  read: () => Promise<T> = async () => undefined as T,
) {
  const entry = hydrateEntry(framework);
  const html = await serverRender(framework, "", entry);
  await fixture(page, `<div id="host">${html}</div>`, `main{width:600px;margin:auto}${css}`);
  await expect(page.locator("h1")).toHaveCount(3);
  expect((await sheets(page)).withCss).toBe(3);
  const before = await read();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (/Hydration (failed|\w+ mismatch)|hydration_mismatch|did not match/.test(message.text()))
      errors.push(message.text());
  });
  await page.addScriptTag({ content: await clientBundle(framework, entry) });
  await page.evaluate(() =>
    (window as unknown as Bundle).fixture.hydrate(document.getElementById("host")!),
  );
  await expect.poll(async () => (await sheets(page)).withCss).toBe(kept(framework));
  const after = await read();
  return { errors, before, after };
}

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
      await expect
        .poll(() => sheets(page))
        .toEqual({ adopted: 1, page: 1, styles: 12, withCss: kept(framework) });
      expect(errors).toEqual([]);
    });

    test("a document alone keeps its own styles, also when a second one mounts", async ({
      page,
    }) => {
      const errors = await open(page, framework, [document_(0)]);
      await expect(page.locator("h1")).toHaveCSS("font-size", "28px");
      const before = await looks(page);
      expect(await sheets(page)).toEqual({ adopted: 0, page: 0, styles: 1, withCss: 1 });
      await page.evaluate(() => (window as unknown as Bundle).handle.update(0, "# Title 0\n\nNew"));
      await expect(page.getByText("New")).toHaveCount(1);
      expect(await sheets(page)).toMatchObject({ adopted: 0, withCss: 1 });

      await mountBeside(page, document_(1));
      await expect(page.locator("h1")).toHaveCount(2);
      await expect.poll(() => sheets(page)).toEqual({ adopted: 1, page: 1, styles: 2, withCss: 1 });
      expect((await looks(page)).slice(0, before.length)).toEqual(before);
      await expect(page.locator("h1").last()).toHaveCSS("font-size", "28px");

      await page.evaluate(() => (window as unknown as Bundle).handle.drop(0));
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("h1")).toHaveCSS("font-size", "28px");
      expect(errors).toEqual([]);
    });

    test("a document that replaces the only one is alone too", async ({ page }) => {
      await open(page, framework, [document_(0)]);
      await expect(page.locator("h1")).toHaveCount(1);
      await page.evaluate(() => (window as unknown as Bundle).handle.drop(0));
      await expect(page.locator("h1")).toHaveCount(0);
      await mountBeside(page, document_(1));
      await expect(page.locator("h1")).toHaveCSS("font-size", "28px");
      expect(await sheets(page)).toEqual({ adopted: 0, page: 0, styles: 1, withCss: 1 });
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

    test("a reply that streams in keeps its styles out of the DOM", async ({ page }) => {
      await open(page, framework, [document_(0), document_(1)]);
      await expect(page.locator("h1")).toHaveCount(2);
      await expect.poll(async () => (await sheets(page)).withCss).toBe(kept(framework));
      const writes = await page.evaluate(() => {
        const seen: number[] = [];
        const observer = new MutationObserver((records) => seen.push(records.length));
        for (const style of document.querySelectorAll("style[data-comark-typeset]"))
          observer.observe(style, { childList: true, characterData: true, subtree: true });
        (window as unknown as { writes: number[] }).writes = seen;
        return seen;
      });
      expect(writes).toEqual([]);
      for (const text of ["# Streamed", "# Streamed in", "# Streamed in pieces\n\nAnd a paragraph"])
        await page.evaluate(
          (markdown) => (window as unknown as Bundle).handle.update(1, markdown),
          text,
        );
      await expect(page.getByRole("heading", { name: "Streamed in pieces" })).toHaveCSS(
        "font-size",
        "28px",
      );
      // Nothing wrote a style back: a re-render that does would bring the 28 kB CSS with it, once per chunk.
      expect(await page.evaluate(() => (window as unknown as { writes: number[] }).writes)).toEqual(
        [],
      );
      expect(await sheets(page)).toMatchObject({
        adopted: 1,
        styles: 2,
        withCss: kept(framework),
      });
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
      const { errors } = await hydrate(page, framework);
      expect(await sheets(page)).toMatchObject({
        adopted: 1,
        page: 1,
        styles: 3,
        withCss: kept(framework),
      });
      await expect(page.locator("h1").first()).toHaveCSS("font-size", "28px");
      expect(errors).toEqual([]);
    });

    test("a page with its own cascade layers is styled the same before and after the move", async ({
      page,
    }) => {
      const css = `@layer theme, base, components, utilities;
        @layer base { h1 { font-size: 40px; color: rgb(10, 20, 30); margin-block-start: 3px } p { line-height: 2 } }
        @layer utilities { h1 { font-weight: 300 } }
        h2 { color: rgb(1, 2, 3) }`;
      const read = () =>
        page.evaluate(() =>
          [...document.querySelectorAll("h1, p")].map((element) => {
            const style = getComputedStyle(element);
            return [
              element.localName,
              style.fontSize,
              style.color,
              style.fontWeight,
              style.lineHeight,
              style.marginBlockStart,
            ].join(" ");
          }),
        );
      const { before, after, errors } = await hydrate(page, framework, css, read);
      expect(after).toEqual(before);
      expect(before).toHaveLength(6);
      expect(errors).toEqual([]);
    });

    test("a document that mounts once the sheet is shared never has its CSS parsed", async ({
      page,
    }) => {
      const errors = await open(page, framework, [document_(0), document_(1)]);
      await expect.poll(async () => (await sheets(page)).adopted).toBe(1);
      const before = await looks(page);
      // Every framework writes a style's text through `innerHTML`, on the style or on the template it's cloned from.
      const writes = await page.evaluate(async (document_) => {
        const inner = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML")!;
        let count = 0;
        Object.defineProperty(Element.prototype, "innerHTML", {
          ...inner,
          // Vue writes a `TrustedHTML`.
          set(html: string | TrustedHTML) {
            if (String(html).includes("@scope")) count++;
            inner.set!.call(this, html);
          },
        });
        const host = document.createElement("div");
        document.getElementById("host")!.after(host);
        await (window as unknown as Bundle).fixture.fixture.mount(host, [document_]);
        while (!host.querySelector("h1")) await new Promise((resolve) => setTimeout(resolve));
        Object.defineProperty(Element.prototype, "innerHTML", inner);
        return count;
      }, document_(2));
      expect(writes).toBe(0);
      await expect(page.locator("h1").last()).toHaveCSS("font-size", "28px");
      expect((await looks(page)).slice(0, before.length)).toEqual(before);
      expect(await sheets(page)).toMatchObject({ adopted: 1, styles: 3, withCss: kept(framework) });
      expect(errors).toEqual([]);
    });

    test("once the sheet is shared, a document in a shadow root or off the page is still styled", async ({
      page,
    }) => {
      await open(page, framework, [document_(0), document_(1)]);
      await expect.poll(async () => (await sheets(page)).adopted).toBe(1);
      const sizes = await page.evaluate(async (document_) => {
        const { fixture } = (window as unknown as Bundle).fixture;
        const shadow = document.createElement("div");
        const inner = document.createElement("div");
        shadow.attachShadow({ mode: "open" }).append(inner);
        document.body.append(shadow);
        await fixture.mount(inner, [document_]);
        const later = document.createElement("div");
        await fixture.mount(later, [document_]);
        while (!inner.querySelector("h1") || !later.querySelector("h1"))
          await new Promise((resolve) => setTimeout(resolve));
        document.body.append(later);
        return [inner, later].map((host) => getComputedStyle(host.querySelector("h1")!).fontSize);
      }, document_(2));
      expect(sizes).toEqual(["28px", "28px"]);
    });

    test("a server render that hydrates after the sheet is shared has no mismatch", async ({
      page,
    }) => {
      const { errors } = await hydrate(page, framework);
      const html = await serverRender(framework, "", hydrateEntry(framework));
      await page.evaluate(async (html) => {
        const late = document.createElement("div");
        late.id = "late";
        late.innerHTML = html;
        document.body.append(late);
        await (window as unknown as Bundle).fixture.hydrate(late);
      }, html);
      await expect(page.locator("#late h1")).toHaveCount(3);
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              [...document.querySelectorAll("#late style")].filter((style) => style.textContent)
                .length,
          ),
        )
        .toBe(0);
      for (const heading of await page.locator("#late h1").all())
        await expect(heading).toHaveCSS("font-size", "28px");
      expect(errors).toEqual([]);
    });

    test("a shadow root gets the sheet, not the page", async ({ page }) => {
      await open(page, framework, [document_(0), document_(1)], true);
      await expect(page.locator("h1")).toHaveCount(2);
      for (const heading of await page.locator("h1").all())
        await expect(heading).toHaveCSS("font-size", "28px");
      await expect
        .poll(() => sheets(page, true))
        .toEqual({ adopted: 1, page: 0, styles: 2, withCss: kept(framework) });
    });
  });
}
