import { readFile } from "node:fs/promises";
import { createHtmlRenderer } from "@comark/html";
import { expect, type Locator, type Page, test } from "@playwright/test";
import annotate, { components } from "../packages/annotate/src/html.ts";
import { fixture } from "./helpers.ts";

const render = createHtmlRenderer({ plugins: [annotate()], components });
// The annotate docs' examples, on a page as wide as the docs' column.
const open = async (page: Page, markdown: string) =>
  fixture(page, await render(markdown), "main{width:46rem;margin:2rem auto}");

const compare = `::compare
:::screenshot{src="/before.png" alt="Filter toolbar wrapping onto a second row" viewport="640x250"}
::::annotation{x=4.5 y=28.7 w=90.9 h=44.4 color="red"}
Moon phase and vibes don't fit, so the toolbar wraps and pushes the table down.
::::

::::annotation{x=22.4 y=50.4 w=13.3 h=20.6 mark="circle" color="red"}
**Apply** sits 6px lower than the chips.
::::
:::

:::screenshot{src="/after.png" alt="Filter toolbar on one row" viewport="640x250"}
::::annotation{x=68 y=33.1 w=13.3 h=16 mark="highlight" color="blue"}
Moon phase and vibes collapse into **+2 filters**.
::::

::::annotation{x=82.5 y=33.1 w=10.9 h=16 mark="check" color="green"}
**Apply** lines up with the chips.
::::
:::
::`;

test("a comparison lines up its screenshots and zooms them with their marks and colors, and their notes beside them", async ({
  page,
}) => {
  await open(page, compare);
  const figure = page.locator("main .ca-compare").first();
  const tops = await figure
    .locator(".ca-frame img")
    .evaluateAll((images) => images.map((image) => Math.round(image.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);

  const mark = figure.locator(".ca-mark").first();
  const color = await mark.evaluate((node) => getComputedStyle(node).color);
  await mark.click({ force: true });
  const zoomed = page.locator(".cz-item .ca-mark").first();
  await expect(zoomed).toBeVisible();
  await expect(zoomed).toHaveCSS("color", color);
  await expect(page.locator(".cz-count")).toHaveText("1 / 2");

  // The notes sit beside the zoomed screenshot, and a mark lights up its note there too.
  const note = page.locator(".cz-aside .ca-notes li").first();
  await expect(note).toBeVisible();
  // Measured once the zoom has finished opening, since its frame scales in.
  await page.waitForFunction(() =>
    document
      .querySelector(".cz-dialog")!
      .getAnimations({ subtree: true })
      .every((animation) => animation.playState !== "running"),
  );
  const aside = await page.locator(".cz-aside").boundingBox();
  const frame = await page.locator(".cz-item .ca-frame").boundingBox();
  expect(aside!.x).toBeGreaterThanOrEqual(frame!.x + frame!.width - 1);
  // Marks can overlap, so the note is the one to point at.
  await note.hover();
  await expect(page.locator('.cz-item .ca-mark[data-n="1"]')).toHaveCSS("--ca-on", "1");
  // The thumbnails are copies too, and stay out of it.
  await expect(page.locator('.cz-thumb .ca-mark[data-n="1"]').first()).not.toHaveCSS(
    "--ca-on",
    "1",
  );
});

test("the zoom maps its copies to the page and back", async ({ page }) => {
  await open(page, compare);
  await page.evaluate(() => {
    const checkMapping = (event: DocumentEventMap["comark-zoom:open"]) => {
      const { content, aside, header, copyOf, originalOf } = event.detail;
      const image = content.querySelector(".ca-frame img")!;
      const note = aside!.querySelector(".ca-notes li")!;
      const toggle = header.querySelector(".ca-hide input")!;
      const originalToggle = event.detail.item.querySelector(".ca-hide input")!;
      const figure = event.detail.item.closest(".ca-screenshot")!;
      Object.assign(window, {
        mapped: {
          index: event.detail.index,
          content: content.matches(".ca-stage"),
          image: originalOf(image) === event.detail.item.querySelector(".ca-frame img"),
          back: copyOf(originalOf(image)!) === image,
          note: originalOf(note) === figure.querySelector(".ca-notes li"),
          toggle: copyOf(originalToggle) === toggle && originalOf(toggle) === originalToggle,
          outside: originalOf(document.body),
        },
      });
    };
    document.addEventListener("comark-zoom:open", checkMapping);
    document.addEventListener("comark-zoom:change", checkMapping);
  });
  await page.locator("main .ca-compare .ca-stage").first().click();
  await expect(page.locator(".cz-dialog")).toBeVisible();
  const mapped = () => page.evaluate(() => (window as unknown as { mapped: unknown }).mapped);
  const expected = {
    content: true,
    image: true,
    back: true,
    note: true,
    toggle: true,
    outside: null,
  };
  expect(await mapped()).toEqual({ ...expected, index: 0 });
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".cz-count")).toHaveText("2 / 2");
  expect(await mapped()).toEqual({ ...expected, index: 1 });
});

test("the entire Hide marks button stays above a scrolling zoom stage", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 600 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/tall.svg", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="1000"><rect width="400" height="1000" fill="white"/></svg>',
    }),
  );
  await open(
    page,
    `::screenshot{src="/tall.svg" alt="Dashboard" viewport="400x1000"}
:::annotation{x=80 y=2 w=18 h=8}
The top right corner.
:::
::`,
  );
  await page.locator("main .ca-stage").click();
  const stage = page.locator(".cz-stage[data-scroll]");
  await expect(stage).toBeVisible();
  await stage.evaluate((node) => (node.scrollTop = node.scrollHeight));
  expect(await stage.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);

  const hide = page.locator(".cz-header .ca-hide");
  const button = (await hide.boundingBox())!;
  expect(button.y + button.height).toBeLessThanOrEqual((await stage.boundingBox())!.y);
  await page.mouse.click(button.x + button.width / 2, button.y + button.height - 1);
  await expect(hide.locator("input")).toBeChecked();
  await expect(page.locator(".cz-item .ca-mark")).toBeHidden();
});

test("a host's `.ca` rule sets the default mark color, on the page and zoomed", async ({
  page,
}) => {
  await open(
    page,
    `::screenshot{src="/after.png" alt="Filter toolbar on one row" title="After" href="https://pr42.preview.example.com/plan"}
:::annotation{x=67.9 y=34.8 w=13 h=14.2}
Extra filters collapse into **+2 filters**.
:::
::`,
  );
  await page.addStyleTag({ content: ".ca{--ca-color:rgb(1, 2, 3)}" });
  const plain = ".ca-mark:not([style*='--ca-color'])";
  const mark = page.locator(`main ${plain}:visible`).first();
  await expect(mark).toHaveCSS("color", "rgb(1, 2, 3)");
  await mark.click({ force: true });
  await expect(page.locator(`.cz-item ${plain}`).first()).toHaveCSS("color", "rgb(1, 2, 3)");
});

test("on a narrow screen, notes above a screenshot off to one side of their points stack under it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 700 });
  await open(
    page,
    `::screenshot{src="/dashboard.png" alt="Dashboard" viewport="1440x860"}
:::annotation{x=24 y=15 w=50 h=70 mark="none" side="top" at=0 to="24,30"}
Reads away from its point.
:::

:::annotation{x=60 y=15 w=20 h=20 mark="none" side="top" at=95 to="60,30"}
Reads the other way.
:::
::`,
  );
  await page.addStyleTag({ content: "main{width:auto;margin:1rem}" });
  const stage = (await page.locator("main .ca-stage").boundingBox())!;
  const notes = page.locator("main .ca-callout");
  await expect(notes).toHaveCount(2);
  expect(
    await page.locator("main .ca-callout-west, main .ca-callout-east").count(),
  ).toBeGreaterThan(0);
  for (const note of await notes.all()) {
    const box = (await note.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(stage.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(stage.x + stage.width + 1);
  }
});

const compareWithOffsetNote = (at: number, text: string) => `::compare
:::screenshot{src="/before.png" alt="Before" viewport="640x250"}
:::
:::screenshot{src="/after.png" alt="After" viewport="640x250"}
::::annotation{x=45 y=33 w=12 h=10 mark="none" side="top" at=${at} to="45,33"}
${text}
::::
:::
::`;
const compareStyle =
  "main{width:970px;margin:2rem auto}main .ca{--ca-note-font:monospace;--ca-note-size:16px}";

async function noteBounds(note: Locator) {
  return note.evaluate((element) => {
    const track = element.closest(".cc-track")!;
    const range = document.createRange();
    range.selectNodeContents(element.querySelector(":scope > div")!);
    const text = range.getBoundingClientRect();
    const clip = track.getBoundingClientRect();
    const images = [...track.querySelectorAll(".ca-frame img")];
    const image = element.closest(".ca-stage")!.querySelector("img")!.getBoundingClientRect();
    return {
      overflow: track.scrollWidth - track.clientWidth,
      inside:
        text.height > 0 &&
        text.left >= image.left &&
        text.right <= image.right &&
        text.top >= clip.top &&
        text.bottom <= clip.top + track.clientHeight,
      aligned: images[0]!.getBoundingClientRect().top === image.top,
      lines: range.getClientRects().length,
    };
  });
}

for (const { direction, at, stacked } of [
  { direction: "east", at: 70, stacked: false },
  { direction: "east", at: 90, stacked: true },
  { direction: "west", at: 10, stacked: true },
]) {
  test(`the ${direction} compare note at ${at} is fully readable without sideways scrolling`, async ({
    page,
  }) => {
    const text = stacked
      ? "The filter menu keeps the most recent values at the top."
      : "New filters first.";
    await fixture(page, await render(compareWithOffsetNote(at, text)), compareStyle);
    const track = page.locator("main .cc-track");
    const note = track.locator(`.ca-callout-${direction}`);
    await expect(note).toHaveCSS("position", stacked ? "static" : "absolute");
    const bounds = await noteBounds(note);
    expect(bounds).toMatchObject({ overflow: 0, inside: true, aligned: true });
    if (!stacked) expect(bounds.lines).toBeGreaterThan(1);
  });
}

for (const { at, text, stacked } of [
  { at: 60, text: "New filters first.", stacked: false },
  {
    at: 92,
    text: "The filter menu keeps the most recent values at the top, so the last filter is one click away.",
    stacked: true,
  },
]) {
  test(`a standalone screenshot's note at ${at}, reading toward its edge, keeps the page from scrolling sideways`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 900, height: 700 });
    await fixture(
      page,
      await render(`::screenshot{src="/dashboard.png" alt="Dashboard" viewport="1440x860"}
:::annotation{x=10 y=15 w=6 h=6 mark="none" side="top" at=${at} to="12,18"}
${text}
:::
::`),
      "main{width:auto;margin:1rem}",
    );
    const note = page.locator("main .ca-callout-east");
    await expect(note).toHaveCSS("position", stacked ? "static" : "absolute");
    const bounds = await note.evaluate((element) => {
      const stage = element.closest(".ca-stage")!.getBoundingClientRect();
      const box = element.getBoundingClientRect();
      const root = document.documentElement;
      return {
        overflow: root.scrollWidth - root.clientWidth,
        inside: box.left >= stage.left - 1 && box.right <= stage.right + 1,
      };
    });
    expect(bounds).toEqual({ overflow: 0, inside: true });
  });
}

test("a compare note refits when its font changes at a fixed comparison width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await fixture(
    page,
    await render(compareWithOffsetNote(66, "Latest filters first.")),
    `${compareStyle}@media (min-width:1300px){main .ca{--ca-note-size:23px}}`,
  );
  const track = page.locator("main .cc-track");
  const note = track.locator(".ca-callout-east");
  await expect(note).toHaveCSS("position", "absolute");
  const width = await track.evaluate((element) => element.clientWidth);
  expect(await noteBounds(note)).toMatchObject({ overflow: 0, inside: true, aligned: true });

  await page.setViewportSize({ width: 1400, height: 720 });
  await expect(note).toHaveCSS("position", "static");
  await expect(track).toHaveJSProperty("clientWidth", width);
  expect(await noteBounds(note)).toMatchObject({ overflow: 0, inside: true, aligned: true });

  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(note).toHaveCSS("position", "absolute");
  expect(await noteBounds(note)).toMatchObject({ overflow: 0, inside: true, aligned: true });
});

test("refitting a stacked compare note does not move the reader", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 320 });
  await fixture(
    page,
    await render(
      compareWithOffsetNote(
        90,
        "The filter menu keeps the most recent values at the top. ".repeat(5).trim(),
      ),
    ),
    compareStyle,
  );
  const note = page.locator("main .ca-callout-east");
  await expect(note).toHaveCSS("position", "static");
  expect(await noteBounds(note)).toMatchObject({ overflow: 0, inside: true, aligned: true });

  const { before, after } = await note.locator(":scope > div").evaluate(async (text) => {
    const frame = () => new Promise(requestAnimationFrame);
    const scrollState = () => ({ height: document.documentElement.scrollHeight, y: scrollY });
    await document.fonts.ready;
    await frame();
    await frame();
    window.scrollTo(0, document.documentElement.scrollHeight);
    await frame();
    const before = scrollState();
    text.append(document.createTextNode(" "));
    await frame();
    await frame();
    return { before, after: scrollState() };
  });
  expect(before.y).toBeGreaterThan(0);
  expect(after).toEqual(before);
  await expect(note).toHaveCSS("position", "static");
});

test("a box frames its area 6px out on a host that sets every element's box-sizing", async ({
  page,
}) => {
  await open(
    page,
    `::screenshot{src="/after.png" alt="Filter toolbar on one row"}
:::annotation{x=40 y=30 w=20 h=20}
The filters.
:::
::`,
  );
  // An unlayered reset beats the comark layer's rules, whatever their specificity.
  await page.addStyleTag({ content: "*{box-sizing:border-box}" });
  const image = await page.locator("main .ca-frame img").boundingBox();
  const mark = await page.locator("main .ca-mark.ca-box").boundingBox();
  if (!image || !mark) throw new Error("The screenshot or its box didn't render.");
  expect(mark.x).toBeCloseTo(image.x + image.width * 0.4 - 6, 0);
  expect(mark.y).toBeCloseTo(image.y + image.height * 0.3 - 6, 0);
  expect(mark.width).toBeCloseTo(image.width * 0.2 + 12, 0);
  expect(mark.height).toBeCloseTo(image.height * 0.2 + 12, 0);
});

test("a side note lines up with its arrow when the screenshot also has a note above it", async ({
  page,
}) => {
  await open(
    page,
    `::screenshot{src="/dashboard.png" alt="Office correlations dashboard"}
:::annotation{x=37 y=33.1 w=16.4 h=5.2 mark="none" side="top"}
Bugs fixed fell with the duck supply.
:::

:::annotation{x=66.1 y=17 w=30.5 h=24.6 mark="none" side="top"}
r now counts the office cat.
:::

:::annotation{x=4 y=77.3 w=92 h=8.2 mark="none" side="left"}
The pigeons ate week 15.
:::
::`,
  );
  const figure = page.locator("main .ca-screenshot.ca-top.ca-left:visible").first();
  await figure.locator(".ca-frame > img").evaluate((image) => (image as HTMLImageElement).decode());
  const middle = (selector: string) =>
    figure.locator(selector).evaluate((node) => {
      const { top, height } = node.getBoundingClientRect();
      return top + height / 2;
    });
  const note = await middle(".ca-callout-left");
  expect(Math.abs(note - (await middle(".ca-arrow-left")))).toBeLessThan(2);
});

test("a slider moves its divider by drag and by key, and no click on it zooms", async ({
  page,
}) => {
  await open(
    page,
    `::compare{mode="slider"}
:::screenshot{src="/before.png" alt="Filter toolbar wrapping onto a second row" viewport="640x250"}
::::annotation{x=22.4 y=50.4 w=13.3 h=20.6 mark="circle" color="red"}
**Apply** sits 6px lower than the chips.
::::
:::

:::screenshot{src="/after.png" alt="Filter toolbar on one row" viewport="640x250"}
::::annotation{x=82.5 y=33.1 w=10.9 h=16 mark="check" color="green"}
**Apply** lines up with the chips.
::::
:::
::`,
  );
  const swipe = page.locator("main .ca-swipe:visible").first();
  const handle = swipe.locator(".ca-handle");
  await expect(handle).toHaveAttribute("aria-valuenow", "50");

  const box = (await swipe.boundingBox())!;
  const y = box.y + box.height * 0.6;
  await page.mouse.move(box.x + box.width * 0.5, y);
  await page.mouse.down();
  for (let step = 1; step <= 10; step++)
    await page.mouse.move(box.x + box.width * (0.5 - 0.025 * step), y);
  await page.mouse.up();
  await expect(handle).toHaveAttribute("aria-valuenow", "25");
  await expect(handle).toHaveAttribute("aria-valuetext", "Before 25%, After 75%");
  await expect(page.locator(".cz-dialog")).toHaveCount(0);

  await handle.focus();
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowLeft");
  await expect(handle).toHaveAttribute("aria-valuenow", "95");

  await swipe.locator(".ca-grip").click();
  await expect(page.locator(".cz-dialog")).toHaveCount(0);

  // Focusing and clicking the handle can scroll the page, so measure the pair again.
  const now = (await swipe.boundingBox())!;
  await page.mouse.click(now.x + now.width * 0.3, now.y + now.height * 0.6);
  await expect(page.locator(".cz-dialog")).toHaveCount(0);
  await expect(swipe).not.toHaveAttribute("data-zoom");
  await expect(page.locator("main .ca-slider")).not.toHaveAttribute("data-wide");
});

test("Copy puts a screenshot on the clipboard with its marks, and a right-click on the image finds the same copy", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, compare);
  const figure = page
    .locator("main .ca-screenshot:visible")
    .filter({ has: page.locator(".ca-mark .ca-stamp") })
    .first();
  await figure.hover();
  await expect(figure.locator(".ca-overlay")).toHaveAttribute("src", /^blob:/);
  await figure.locator(".ca-copy").click();
  await expect(figure.locator(".ca-copy-status")).toHaveText("Copied");

  // The copy holds the figure with a margin, so the first stamp's color is where the stamp sits on the page.
  const [copied, expected] = await figure.evaluate(async (node) => {
    const [item] = await navigator.clipboard.read();
    const bitmap = await createImageBitmap(await item!.getType("image/png"));
    const box = node.getBoundingClientRect();
    const stamp = node.querySelector(".ca-mark .ca-stamp")!;
    const at = stamp.getBoundingClientRect();
    const scale = bitmap.width / (box.width + 32);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    const x = Math.round((at.left + at.width / 2 - box.left + 16) * scale);
    const y = Math.round((at.top + 2 - box.top + 16) * scale);
    const pixel = [...context.getImageData(x, y, 1, 1).data].slice(0, 3);
    context.fillStyle = getComputedStyle(stamp).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return [pixel, [...context.getImageData(0, 0, 1, 1).data].slice(0, 3)];
  });
  for (const [index, channel] of copied.entries())
    expect(Math.abs(channel - expected[index]!)).toBeLessThan(24);

  // The first right-click hits the frame, which arms the invisible copy before
  // the browser dispatches contextmenu to that copy.
  await figure.locator(".ca-frame").evaluate((frame) => {
    frame.addEventListener(
      "contextmenu",
      (event) => {
        const target = event.target as Element;
        const state = window as typeof window & {
          __annotateContextTarget?: string;
          __annotateContextArmed?: boolean;
        };
        state.__annotateContextTarget = target.className;
        state.__annotateContextArmed = target.matches(".ca-overlay[data-menu]");
        (event.target as HTMLElement).click();
      },
      { once: true },
    );
  });
  const frame = figure.locator(".ca-frame");
  await frame.click({ button: "right" });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const state = window as typeof window & {
          __annotateContextTarget?: string;
          __annotateContextArmed?: boolean;
        };
        return [state.__annotateContextTarget, state.__annotateContextArmed];
      }),
    )
    .toEqual(["ca-overlay", true]);
  await expect(page.locator(".cz-dialog")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+c");
  await expect(page.locator(".cz-header .ca-copy-status")).toHaveText("Copied");
});

for (const modifier of ["Control", "Meta"]) {
  test(`${modifier}+C copies the screenshot reached by Tab with its notes`, async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(
      page,
      `::screenshot{src="/before.png" alt="Filter toolbar" viewport="640x250"}
:::annotation{x=4.5 y=28.7 w=90.9 h=44.4 color="red"}
The toolbar wraps.
:::
::`,
    );
    await page.keyboard.press("Tab");
    const figure = page.locator("main .ca-screenshot");
    await expect(figure.locator(".ca-stage")).toBeFocused();
    await page.evaluate(() => navigator.clipboard.writeText("before copying"));
    await page.keyboard.press(`${modifier}+c`);
    // Chromium can defer PNG encoding under load; wait for the completed write before reading it.
    await expect(figure.locator(".ca-copy-status")).toHaveText("Copied", { timeout: 15_000 });
    const copiedHeight = await page.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      const bitmap = await createImageBitmap(await item!.getType("image/png"));
      return bitmap.height;
    });
    const stage = await figure.locator(".ca-stage").boundingBox();
    expect(copiedHeight).toBeGreaterThan(
      stage!.height * (await page.evaluate(() => devicePixelRatio)),
    );
    await expect(page.locator(".cz-dialog")).toHaveCount(0);
  });
}

test("a zoomed screenshot's Copy sits in the header before Close, clear of the image and its marks", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const body =
    await render(`::screenshot{src="/fixture/shot.png" alt="Dashboard" viewport="1280x800"}
:::annotation{x=80 y=2 w=18 h=8 mark="box" color="red"}
The top right corner.
:::
::`);
  const shot = await readFile(new URL("../docs/public/dashboard.png", import.meta.url));
  await page.route("**/fixture/shot.png", (route) =>
    route.fulfill({ contentType: "image/png", body: shot }),
  );
  await page.route("**/fixture/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8"><style>main{width:720px;padding:80px}</style><main>${body}</main>`,
    }),
  );
  await page.goto("/fixture/", { waitUntil: "domcontentloaded" });
  await page.locator(".ca-screenshot .ca-stage").first().click();
  await expect(page.locator(".cz-dialog")).toBeVisible();

  const copy = page.locator(".cz-header .ca-zoom-tools .ca-copy");
  await expect(copy).toBeVisible();
  await expect(page.locator(".cz-header .ca-zoom-tools .ca-hide")).toBeVisible();
  await expect(page.locator(".cz-item :is(.ca-copy,.ca-copy-status,.ca-hide)")).toHaveCount(0);
  expect(
    await page
      .locator(".cz-header")
      .evaluate((header) => [...header.children].map((child) => child.className).slice(-2)),
  ).toEqual(["ca-zoom-tools", "cz-close"]);
  const frame = await page.locator(".cz-item .ca-frame").boundingBox();
  for (const part of [copy, page.locator(".cz-header .ca-hide")]) {
    const button = await part.boundingBox();
    expect(button!.y + button!.height).toBeLessThanOrEqual(frame!.y);
  }

  await copy.click();
  await expect(copy).toHaveAttribute("data-state", "done");
  await expect(page.locator(".cz-header .ca-copy-status")).toHaveText("Copied");
  const size = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const bitmap = await createImageBitmap(await item!.getType("image/png"));
    return bitmap.width;
  });
  expect(size).toBeGreaterThan(0);
});

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 320, height: 568 },
  { width: 844, height: 390 },
]) {
  for (const failure of ["clipboard", "CORS"]) {
    test(`zoomed Copy keeps ${failure} failure feedback in the header at ${viewport.width}x${viewport.height}`, async ({
      page,
      context,
    }) => {
      await page.setViewportSize(viewport);
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      if (failure === "clipboard") {
        await page.addInitScript(() => {
          navigator.clipboard.write = async (items) => {
            await items[0]!.getType("image/png");
            throw new DOMException("Clipboard access denied", "NotAllowedError");
          };
        });
      }
      const src = failure === "CORS" ? "https://screenshots.example/shot.png" : "/fixture/shot.png";
      const body = await render(`::screenshot{src="${src}" alt="Dashboard" viewport="1280x800"}
:::annotation{x=80 y=2 w=18 h=8 mark="box" color="red"}
The top right corner.
:::
::`);
      const shot = await readFile(new URL("../docs/public/dashboard.png", import.meta.url));
      await page.route("**/shot.png", (route) =>
        route.fulfill({
          contentType: "image/png",
          headers: { "access-control-allow-origin": "https://another-site.example" },
          body: shot,
        }),
      );
      await page.route("**/fixture/", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `<!doctype html><meta charset="utf-8"><style>main{max-width:720px;margin:auto}</style><main>${body}</main>`,
        }),
      );
      await page.goto("/fixture/", { waitUntil: "domcontentloaded" });
      await page.locator(".ca-screenshot .ca-stage").first().click();
      const copy = page.locator(".cz-header .ca-copy");
      await page.waitForFunction(() =>
        document
          .querySelector(".cz-dialog")!
          .getAnimations({ subtree: true })
          .every((animation) => animation.playState !== "running"),
      );
      await copy.click();
      await expect(copy).toHaveAttribute("data-state", "failed");
      const status = page.locator(".cz-header .ca-copy-status");
      await expect(status).toHaveText(
        failure === "CORS"
          ? "The image's server doesn't allow copying it (no CORS)."
          : "This page can't write to the clipboard. Right-click the image and copy it instead.",
      );
      await expect(status).toBeVisible();
      const feedback = (await status.boundingBox())!;
      const header = (await page.locator(".cz-header").boundingBox())!;
      const item = (await page.locator(".cz-item").boundingBox())!;
      expect(feedback.y).toBeGreaterThanOrEqual(header.y);
      expect(feedback.y + feedback.height).toBeLessThanOrEqual(header.y + header.height);
      expect(feedback.y + feedback.height).toBeLessThanOrEqual(item.y);
      expect(feedback.x).toBeGreaterThanOrEqual(0);
      expect(feedback.x + feedback.width).toBeLessThanOrEqual(viewport.width);
    });
  }
}

test("Copy keeps a circle's whole loop, where it reaches past its area", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // A wide, short area, which the loop overshoots most.
  const body =
    await render(`::screenshot{src="/fixture/shot.png" alt="Dashboard" viewport="1280x800"}
:::annotation{x=30 y=40 w=40 h=6 mark="circle" color="red"}
A wide row.
:::
::`);
  const shot = await readFile(new URL("../docs/public/dashboard.png", import.meta.url));
  await page.route("**/fixture/shot.png", (route) =>
    route.fulfill({ contentType: "image/png", body: shot }),
  );
  await page.route("**/fixture/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8"><style>main{width:720px;padding:80px}</style><main>${body}</main>`,
    }),
  );
  await page.goto("/fixture/", { waitUntil: "domcontentloaded" });
  const figure = page.locator(".ca-screenshot").first();
  await figure.hover();
  await expect(figure.locator(".ca-overlay")).toHaveAttribute("src", /^blob:/);
  await figure.locator(".ca-copy").click();
  await expect(figure.locator(".ca-copy-status")).toHaveText("Copied");

  // The loop's left end lies outside its viewBox; the copy shows red there, as the page does.
  const found = await figure.evaluate(async (node) => {
    const [item] = await navigator.clipboard.read();
    const bitmap = await createImageBitmap(await item!.getType("image/png"));
    const box = node.getBoundingClientRect();
    const svg = node.querySelector(".ca-mark svg")!.getBoundingClientRect();
    const loop = node.querySelector(".ca-mark svg path")!.getBoundingClientRect();
    const scale = bitmap.width / (box.width + 32);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    const x = Math.round((loop.left + 1 - box.left + 16) * scale);
    let red = 0;
    for (let y = loop.top; y <= loop.bottom; y++) {
      const [r = 0, g = 0, b = 0] = context.getImageData(
        x,
        Math.round((y - box.top + 16) * scale),
        1,
        1,
      ).data;
      if (r > 150 && g < 110 && b < 110) red++;
    }
    return { outside: loop.left < svg.left - 4, red };
  });
  expect(found.outside).toBe(true);
  expect(found.red).toBeGreaterThan(0);
});

async function copiedOriginal(image: Locator) {
  return image.evaluate(async (source: HTMLImageElement) => {
    const [item] = await navigator.clipboard.read();
    const bitmap = await createImageBitmap(await item!.getType("image/png"));
    const { width, height } = bitmap;
    if (width !== source.naturalWidth || height !== source.naturalHeight) return false;
    const context = new OffscreenCanvas(width, height).getContext("2d")!;
    context.drawImage(source, 0, 0);
    const expected = context.getImageData(0, 0, width, height).data;
    context.clearRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0);
    return context.getImageData(0, 0, width, height).data.every((v, i) => v === expected[i]);
  });
}

test("Copy in zoom follows its own Hide marks toggle after hover prepares an annotated copy", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, compare);
  const figure = page.locator("main .ca-screenshot").last();
  const image = figure.locator(".ca-frame > img:not(.ca-overlay)");
  await image.hover();
  await expect(figure.locator(".ca-overlay")).toHaveAttribute("src", /^blob:/);
  await image.click();
  const tools = page.locator(".cz-header");
  await tools.locator(".ca-hide").click();
  await tools.locator(".ca-copy").click();
  await expect(tools.locator(".ca-copy-status")).toHaveText("Copied");
  expect(await copiedOriginal(image)).toBe(true);
  await expect(figure.locator(".ca-hide input")).not.toBeChecked();

  await tools.locator(".ca-hide").click();
  await expect(tools.locator(".ca-copy-status")).toBeEmpty();
  await page.keyboard.press("ControlOrMeta+c");
  await expect(tools.locator(".ca-copy-status")).toHaveText("Copied");
  expect(await copiedOriginal(image)).toBe(false);
});

test("Hide marks copies only the original image without zooming", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(
    page,
    `::screenshot{src="/before.png" alt="Filter toolbar" viewport="640x250"}
:::annotation{x=4.5 y=28.7 w=40 h=44.4 color="red"}
The toolbar wraps.
:::

:::annotation{x=60 y=40 w=10 h=10 side="right"}
Apply sits low.
:::
::`,
  );
  const figure = page.locator("main .ca-screenshot");
  const toggle = figure.locator(".ca-hide");
  const marks = figure.locator(":is(.ca-mark,.ca-arrow)");
  await expect(marks).toHaveCount(3);
  // Like Copy, it shows on hover, beside Copy.
  await expect(toggle).toHaveCSS("opacity", "0");
  await figure.locator(".ca-frame > img:not(.ca-overlay)").hover();
  await expect(toggle).toHaveCSS("opacity", "1");
  const [hide, copy] = [await toggle.boundingBox(), await figure.locator(".ca-copy").boundingBox()];
  expect(hide!.x + hide!.width).toBeLessThan(copy!.x);

  await expect(toggle.locator(".ca-eye")).toBeVisible();
  await expect(toggle.locator(".ca-eye-off")).toBeHidden();
  await toggle.click();
  await expect(toggle.locator("input")).toBeChecked();
  // The icon says the marks are hidden.
  await expect(toggle.locator(".ca-eye")).toBeHidden();
  await expect(toggle.locator(".ca-eye-off")).toBeVisible();
  for (const mark of await marks.all()) await expect(mark).toBeHidden();
  await expect(page.locator(".cz-dialog")).toHaveCount(0);
  // It stays while the marks are hidden, so the reader can bring them back.
  await page.mouse.move(0, 0);
  await expect(toggle).toHaveCSS("opacity", "1");

  await figure.locator(".ca-copy").click();
  await expect(figure.locator(".ca-copy-status")).toHaveText("Copied");
  const image = figure.locator(".ca-frame > img:not(.ca-overlay)");
  expect(await copiedOriginal(image)).toBe(true);
  await image.dispatchEvent("pointerdown", { button: 2 });
  await expect(figure.locator(".ca-overlay[data-menu]")).toHaveCount(0);

  // A zoomed copy keeps the reader's choice, and the keyboard brings the marks back.
  await figure.locator(".ca-stage").click({ position: { x: 10, y: 10 } });
  await expect(page.locator(".cz-item .ca-mark")).toHaveCount(2);
  for (const mark of await page.locator(".cz-item .ca-mark").all()) await expect(mark).toBeHidden();
  const zoomedToggle = page.locator(".cz-header .ca-hide input");
  // Native dialog focus wrapping varies; check that forward Tab reaches Hide marks.
  for (let tabs = 0; tabs < 4; tabs++) {
    await page.keyboard.press("Tab");
    if (await zoomedToggle.evaluate((input) => input === document.activeElement)) break;
  }
  await expect(zoomedToggle).toBeFocused();
  await page.keyboard.press("Space");
  await expect(zoomedToggle).not.toBeChecked();
  for (const mark of await page.locator(".cz-item .ca-mark").all())
    await expect(mark).toBeVisible();
  // In the header it comes before Copy and Close.
  await page.keyboard.press("Tab");
  await expect(page.locator(".cz-header .ca-copy")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator(".cz-close")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(zoomedToggle).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".cz-dialog")).toHaveCount(0);
  await toggle.locator("input").focus();
  await page.keyboard.press("Space");
  await expect(toggle.locator("input")).not.toBeChecked();
  for (const mark of await marks.all()) await expect(mark).toBeVisible();
});

test("hovering a mark or its note fades the other marks", async ({ page }) => {
  await open(
    page,
    `::screenshot{src="/after.png" alt="Filter toolbar on one row" viewport="640x250"}
:::annotation{x=5 y=30 w=15 h=20}
Search.
:::

:::annotation{x=40 y=30 w=15 h=20}
Chips.
:::

:::annotation{x=75 y=30 w=15 h=20}
Apply.
:::
::`,
  );
  const mark = (n: number) => page.locator(`main .ca-mark[data-n="${n}"]`);
  for (const n of [1, 2, 3]) await expect(mark(n)).toHaveCSS("opacity", "1");
  await page.locator('main .ca-notes li[data-n="2"]').hover();
  await expect(mark(2)).toHaveCSS("opacity", "1");
  await expect(mark(1)).toHaveCSS("opacity", "0.35");
  await expect(mark(3)).toHaveCSS("opacity", "0.35");
  await mark(3).hover();
  await expect(mark(3)).toHaveCSS("opacity", "1");
  await expect(mark(2)).toHaveCSS("opacity", "0.35");
  await page.mouse.move(0, 0);
  for (const n of [1, 2, 3]) await expect(mark(n)).toHaveCSS("opacity", "1");
});

const inTable = `| Screen | Where |
| --- | --- |
| Filters | :screenshot{of="filters"} |

::screenshot{#filters src="/before.png" alt="Filter toolbar wrapping onto a second row" title="Filters" viewport="640x250" href="https://example.com/preview"}
:::annotation{x=40 y=28.7 w=20 h=44.4 color="red"}
Moon phase and vibes don't fit.
:::

:::annotation{x=55 y=45 w=12 h=16 side="right"}
Toolbar wraps here.
:::

Before the layout fix.
::
`;

test("a screenshot a table cell names is a thumbnail with a dot per mark, and opens as the whole figure", async ({
  page,
}) => {
  await open(page, inTable);
  const thumbnail = page.locator("td .ca-thumb");
  // 8rem wide at most, at the capture's ratio.
  const box = (await thumbnail.boundingBox())!;
  expect(box.width).toBe(128);
  expect(box.height).toBe(50);
  await expect(thumbnail.locator(".ca-notes")).toBeHidden();
  await expect(thumbnail.locator(".ca-mark .ca-stamp").first()).toBeHidden();
  await expect(page.locator("main > .ca")).toHaveCount(0);
  const dot = await thumbnail
    .locator(".ca-mark")
    .first()
    .evaluate((mark) => {
      const style = getComputedStyle(mark, "::after");
      const { left, width } = mark.getBoundingClientRect();
      return { size: style.width, middle: left + width / 2 };
    });
  expect(dot.size).toBe("7px");
  expect(Math.round(dot.middle - box.x)).toBe(64);

  await thumbnail.locator(".ca-stage").click();
  const stage = page.locator(".cz-dialog .cz-item .ca-stage");
  await expect(stage.locator(".ca-mark .ca-stamp").first()).toBeVisible();
  await expect(page.locator(".cz-dialog .cz-aside")).toContainText(
    "Moon phase and vibes don't fit.",
  );
  await expect(page.locator(".cz-dialog .cz-title")).toHaveText("Filters");
  await expect(page.locator(".cz-dialog .cz-link")).toHaveAttribute(
    "href",
    "https://example.com/preview",
  );
  // Laid out as wide as a page's column, not as the thumbnail scaled up: the number keeps its size.
  await expect.poll(async () => (await stage.boundingBox())!.width).toBeGreaterThan(500);
  const stamp = (await stage.locator(".ca-mark .ca-stamp").first().boundingBox())!;
  expect(stamp.width).toBeLessThan(30);

  await page.keyboard.press("Escape");
  await expect(page.locator(".cz-dialog")).toHaveCount(0);
  await expect(thumbnail.locator(".ca-stage")).toBeFocused();
});

test("a thumbnail's full figure is readable when scripts are blocked", async ({ page }) => {
  await page.route("**/fixture/", async (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      headers: { "Content-Security-Policy": "script-src 'none'" },
      body: `<!doctype html>${await render(inTable)}`,
    }),
  );
  await page.goto("/fixture/");
  const figure = page.locator("td .ca-thumb");
  await expect(figure.locator(".ca-mark .ca-stamp").first()).toBeVisible();
  await expect(figure.getByText("Moon phase and vibes don't fit.")).toBeVisible();
  await expect(figure.getByText("Toolbar wraps here.")).toBeVisible();
  await expect(figure.getByText("Before the layout fix.")).toBeVisible();
  await expect(figure.getByRole("link", { name: "example.com" })).toBeVisible();
});

test("Copy from a thumbnail exports the same PNG pixels as the full figure", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Clipboard PNG reads require Chromium");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const standalone = inTable
    .slice(inTable.indexOf("::screenshot{"))
    .replace("#filters ", "#standalone ");
  await fixture(
    page,
    await render(`${inTable}\n${standalone}`),
    "main{width:720px;margin:2rem auto}#standalone{position:fixed;left:-10000px;top:0;width:720px}",
  );
  await page.locator("td .ca-stage").click();
  await page.locator(".cz-header .ca-copy").click();
  await expect(page.locator(".cz-header .ca-copy-status")).toHaveText("Copied");
  const same = await page.locator("#standalone").evaluate(async (figure) => {
    if (!(figure instanceof HTMLElement)) throw new Error("Expected an HTML figure");
    const [item] = await navigator.clipboard.read();
    const copied = await createImageBitmap(await item!.getType("image/png"));
    const reference = await createImageBitmap(await window.__comarkAnnotate!.capture(figure));
    if (copied.width !== reference.width || copied.height !== reference.height) return false;
    const context = new OffscreenCanvas(copied.width, copied.height).getContext("2d")!;
    const pixels = (image: ImageBitmap) => {
      context.clearRect(0, 0, image.width, image.height);
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, image.width, image.height).data;
    };
    const actual = pixels(copied);
    const expected = pixels(reference);
    return actual.every((value, index) => Math.abs(value - expected[index]!) <= 2);
  });
  expect(same).toBe(true);
});

test("an unsized thumbnail reserves its row height while the image downloads", async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/before.png", async (route) => {
    await pending;
    await route.continue();
  });
  await page.route("**/fixture/", async (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: `<!doctype html>${await render(inTable.replace(' viewport="640x250"', ""))}`,
    }),
  );
  await page.goto("/fixture/", { waitUntil: "domcontentloaded" });
  const thumbnail = page.locator("td .ca-stage");
  try {
    await expect(thumbnail).toHaveCSS("height", "64px");
  } finally {
    release();
  }
  await expect
    .poll(() => thumbnail.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await expect(thumbnail).toHaveCSS("height", "64px");
});

test("a screenshot narrower than the column keeps its capture width, with its mark on its point, and zooms to fill the view", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/tooltip.svg", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="530" height="506"><rect width="530" height="506" fill="white"/></svg>',
    }),
  );
  await open(
    page,
    `::screenshot{src="/tooltip.svg" alt="Tooltip" viewport="265x253"}
:::annotation{x=50 y=40 w=20 h=10 side="bottom"}
The row that changed.
:::
::`,
  );
  const image = (await page.locator("main .ca-frame img").boundingBox())!;
  expect(image.width).toBe(265);
  expect(Math.round(image.height)).toBe(253);
  const mark = (await page.locator("main .ca-mark").first().boundingBox())!;
  expect(mark.x + mark.width / 2).toBeCloseTo(image.x + 265 * 0.6, -1);

  await page.locator("main .ca-stage").click();
  const zoomed = (await page.locator(".cz-item .ca-frame img").boundingBox())!;
  expect(zoomed.width).toBeGreaterThan(265 * 1.5);
});

for (const comparison of [false, true]) {
  test(`a centered callout fits a narrow ${comparison ? "comparison slide" : "screenshot"}`, async ({
    page,
  }) => {
    const note = 'annotation{x=20 y=35 w=20 h=10 mark="none"';
    const text = "The filter menu keeps the most recent values at the top.";
    const markdown = comparison
      ? `::compare
:::screenshot{src="/before.png" alt="Before" viewport="180x170"}
::::${note} side="top"}
${text}
::::
:::
:::screenshot{src="/after.png" alt="After" viewport="180x170"}
:::
::`
      : `::screenshot{src="/before.png" alt="Before" viewport="180x170"}
:::${note} side="bottom"}
${text}
:::
::`;
    await fixture(page, await render(markdown), compareStyle);
    const callout = page.locator("main .ca-callout");
    await expect(callout).toBeVisible();
    await expect
      .poll(() =>
        callout.evaluate((element) => {
          const image = element.closest(".ca-stage")!.querySelector("img")!.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(element.querySelector(":scope > div")!);
          const words = range.getBoundingClientRect();
          return image.width === 180 && words.left >= image.left && words.right <= image.right;
        }),
      )
      .toBe(true);
    if (comparison)
      expect(await noteBounds(callout)).toMatchObject({ inside: true, aligned: true });
  });
}

test("copying a narrow screenshot exports its image and padding, not the column", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.route("**/small.svg", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="340"><rect width="360" height="340" fill="white"/></svg>',
    }),
  );
  await fixture(
    page,
    await render('::screenshot{src="/small.svg" alt="Small capture" viewport="180x170"}\n::'),
    compareStyle,
  );
  const copy = page.locator("main .ca-copy");
  await page.locator("main .ca-frame").hover();
  await copy.click();
  await expect(copy).toHaveAttribute("data-state", "done");
  const size = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const { width, height } = await createImageBitmap(await item!.getType("image/png"));
    return { width, height };
  });
  expect(size).toEqual({ width: 424, height: 404 });
});
