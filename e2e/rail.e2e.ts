import { createHtmlRenderer } from "@comark/html";
import { expect, type Page, test } from "@playwright/test";
import comarkUi from "../packages/ui/src/html.ts";

const render = createHtmlRenderer(
  comarkUi({
    outline: { rail: true },
    chips: { download: false },
    badge: { download: false },
    icon: { fetch: false },
    diagrams: { draw: false },
    code: false,
  }),
);

const flowchart = `\`\`\`mermaid
flowchart LR
  A[Module] -->|"addTemplate()"| B["nuxt.options.build.templates<br/>stored, not run"]
  B -->|"generateApp() at startup<br/>runs getContents"| C["nuxt.vfs<br/>text in memory"]
  C --> D["Vite loads #build/..."]
\`\`\``;
const text = Array.from({ length: 8 }, () => "Pigeons home from far away. ".repeat(12)).join(
  "\n\n",
);
const sections = (extra = "") =>
  [
    "# Pigeon tracker",
    `## Install\n\n${text}`,
    extra,
    `## Usage\n\n${text}`,
    `### Options\n\n${text}`,
    `## FAQ\n\n${text}`,
  ]
    .filter(Boolean)
    .join("\n\n");

const carousel = '::carousel{title="Tour" columns=3}\nOne\n\nTwo\n\nThree\n\nFour\n\nFive\n::';

// A 46rem column, the way a review doc lays out its text. With `room`, the page gives wide blocks the room on each side
// of it, and takes the outline's column off the room after it while the outline keeps one, as the outline page's docs
// show. A carousel's slides run into the same room.
async function open(page: Page, width: number, { room = false, diagram = false, extra = "" } = {}) {
  await page.setViewportSize({ width, height: 800 });
  const css = room
    ? "main{--comark-wide-start:calc((100vw - 100%) / 2 - 1.5rem);--comark-wide-end:calc((100vw - 100%) / 2 - 1.5rem)}" +
      ":root[data-comark-rail] main{--comark-wide-end:calc((100vw - 100%) / 2 - 1.5rem - var(--comark-rail-width))}" +
      "main>.cc{--cc-bleed:var(--comark-wide-end)}"
    : "";
  await page.setContent(
    `<!doctype html><meta charset="utf-8"><style>body{margin:0}main{width:46rem;margin:auto}pre{overflow-x:auto}pre>code{display:block;width:max-content}${css}</style><main>${await render(
      sections(diagram ? flowchart : extra),
    )}</main>`,
  );
}

const box = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((node) => node.getBoundingClientRect().toJSON() as DOMRect);
const clientWidth = (page: Page) => page.evaluate(() => document.documentElement.clientWidth);
const reserved = (page: Page) =>
  page.evaluate(() => document.documentElement.hasAttribute("data-comark-rail"));

test("the outline sits beside a 46rem column, 4rem from the text", async ({ page }) => {
  await open(page, 1440);
  const rail = page.locator(".cto-rail");
  await expect(rail).toBeVisible();
  const [main, nav, edge] = [
    await box(page, "main"),
    await box(page, ".cto-rail"),
    await clientWidth(page),
  ];
  expect(nav.left - main.right).toBeCloseTo(64, 0);
  expect(nav.width).toBeLessThanOrEqual(240);
  expect(nav.right).toBeLessThanOrEqual(edge - 24);
  await expect(rail.locator(".cto-title")).toHaveText("On this page");
  expect(await reserved(page)).toBe(false);
});

test("the outline hides where it doesn't fit", async ({ page }) => {
  await open(page, 900);
  await expect(page.locator(".cto-rail")).toBeHidden();
});

test("the outline keeps clear of what the page covers at its right edge", async ({ page }) => {
  await open(page, 1440);
  await expect(page.locator(".cto-rail")).toBeVisible();
  await page.evaluate(() =>
    document.documentElement.style.setProperty("--comark-inset-end", "400px"),
  );
  // The column ends at 1088px, and the panel covers everything right of about 1025px, so the outline has no room.
  await expect(page.locator(".cto-rail")).toBeHidden();
  await page.evaluate(() =>
    document.documentElement.style.setProperty("--comark-inset-end", "100px"),
  );
  await expect(page.locator(".cto-rail")).toBeVisible();
  const [nav, edge] = [await box(page, ".cto-rail"), await clientWidth(page)];
  expect(nav.right).toBeLessThanOrEqual(edge - 100 - 24);
});

test("beside a long diagram, the outline keeps a column right of it, and the diagram moves toward the room before the text", async ({
  page,
}) => {
  await open(page, 1440, { room: true, diagram: true });
  const rail = page.locator(".cto-rail");
  await expect(rail).toBeVisible();
  expect(await reserved(page)).toBe(true);
  const [diagram, nav, edge] = [
    await box(page, ".pele-diagram"),
    await box(page, ".cto-rail"),
    await clientWidth(page),
  ];
  const natural = await page
    .locator(".pele-diagram svg")
    .evaluate((svg) => Number(svg.getAttribute("width")));
  // The diagram keeps its own width, and the outline sits 2.5rem to 4rem right of it (it closes the gap when the page
  // measures its room from 100vw, scrollbar included), inside the window.
  expect(
    await page.locator(".pele-diagram svg").evaluate((svg) => svg.getBoundingClientRect().width),
  ).toBeCloseTo(natural, 0);
  expect(nav.left - diagram.right).toBeGreaterThanOrEqual(40);
  expect(nav.left - diagram.right).toBeLessThanOrEqual(64);
  expect(nav.width).toBe(200);
  expect(nav.right).toBeLessThanOrEqual(edge - 24);
  expect(
    await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--comark-rail-width"),
    ),
  ).toBe("264px");
});

test("beside a carousel whose slides run into the room, the outline keeps a column right of the slides", async ({
  page,
}) => {
  await open(page, 1440, { room: true, extra: carousel });
  await expect(page.locator(".cto-rail")).toBeVisible();
  expect(await reserved(page)).toBe(true);
  const [main, track, nav, edge] = [
    await box(page, "main"),
    await box(page, ".cc-track"),
    await box(page, ".cto-rail"),
    await clientWidth(page),
  ];
  expect(track.right).toBeGreaterThan(main.right + 40);
  expect(nav.left - track.right).toBeGreaterThanOrEqual(40);
  expect(nav.left - track.right).toBeLessThanOrEqual(64);
  expect(nav.right).toBeLessThanOrEqual(edge - 24);
});

test("wrapping a paragraph keeps the outline column in place", async ({ page }) => {
  await open(page, 1440, { room: true, extra: carousel });
  await expect(page.locator(".cto-rail")).toBeVisible();
  expect(await reserved(page)).toBe(true);
  const changes = await page.evaluate(async () => {
    const frame = () => new Promise(requestAnimationFrame);
    await frame();
    await frame();
    let changes = 0;
    const observer = new MutationObserver((records) => (changes += records.length));
    observer.observe(document.documentElement, { attributeFilter: ["data-comark-rail"] });
    const paragraph = document.querySelector("main > p")!;
    paragraph.append("Another line of text. ".repeat(20));
    await frame();
    await frame();
    await frame();
    observer.disconnect();
    return changes;
  });
  expect(changes).toBe(0);
  await page.locator("main").evaluate((main) => (main.style.width = "70rem"));
  await expect(page.locator(".cto-rail")).toBeHidden();
});

// Adds blocks before the outline one frame at a time, the way a streamed document grows, and counts the writes to
// `data-comark-rail` and to the links.
const stream = (page: Page, blocks: string[]) =>
  page.evaluate(async (blocks) => {
    const settle = async () => {
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    };
    await settle();
    const writes = { column: 0, links: 0 };
    const observer = new MutationObserver((records) => {
      for (const { target } of records)
        writes[target === document.documentElement ? "column" : "links"]++;
    });
    const nav = document.querySelector(".cto-rail")!;
    observer.observe(document.documentElement, { attributeFilter: ["data-comark-rail"] });
    observer.observe(nav, { attributeFilter: ["aria-current"], subtree: true });
    for (const block of blocks) {
      nav.insertAdjacentHTML("beforebegin", block);
      await settle();
    }
    observer.disconnect();
    return writes;
  }, blocks);

test("streamed paragraphs keep the outline in place, and a streamed wide block moves it", async ({
  page,
}) => {
  await open(page, 1440, { room: true, extra: carousel });
  expect(await reserved(page)).toBe(true);
  expect((await stream(page, Array(5).fill("<p>More text.</p>"))).column).toBe(0);
  expect(await reserved(page)).toBe(true);

  await open(page, 1440);
  await stream(page, [
    "<p>More text.</p>",
    '<div data-wide class="late" style="width:50rem;height:4rem"></div>',
  ]);
  const [nav, late] = [await box(page, ".cto-rail"), await box(page, ".late")];
  expect(nav.left - late.right).toBeGreaterThanOrEqual(40);
});

test("a streamed block that grows wide moves the outline when the next one arrives", async ({
  page,
}) => {
  for (const block of [
    '<div data-wide class="grows" style="width:20rem"></div>',
    '<div><div class="grows" style="width:20rem"></div></div>',
  ]) {
    await open(page, 1440);
    const before = await box(page, ".cto-rail");
    await stream(page, [block]);
    expect((await box(page, ".cto-rail")).left).toBe(before.left);
    await page.locator(".grows").evaluate((part) => (part.style.width = "50rem"));
    await stream(page, ["<p>More text.</p>"]);
    const [nav, grown] = [await box(page, ".cto-rail"), await box(page, ".grows")];
    expect(nav.left - grown.right).toBeGreaterThanOrEqual(40);
  }
});

test("a heading in a closed block doesn't throw off which one is being read", async ({ page }) => {
  await open(page, 1440);
  await page.evaluate(() => {
    const details = document.createElement("details");
    const usage = document.querySelector("#usage")!;
    usage.before(details);
    details.append(usage);
  });
  const current = page.locator(".cto-rail a[aria-current]");
  await page.locator("#faq").evaluate((heading) => heading.scrollIntoView());
  await expect(current).toHaveText("FAQ");
  await page.locator("#options").evaluate((heading) => heading.scrollIntoView());
  await expect(current).toHaveText("Options");
});

test("a wide block that leaves gives the outline its place back", async ({ page }) => {
  await open(page, 1440);
  const before = await box(page, ".cto-rail");
  await stream(page, ['<div data-wide class="leaves" style="width:50rem;height:4rem"></div>']);
  expect((await box(page, ".cto-rail")).left).toBeGreaterThan(before.left);
  await page.locator(".leaves").evaluate((block) => block.remove());
  await expect.poll(async () => (await box(page, ".cto-rail")).left).toBe(before.left);
});

test("the outline marks a heading whose id and link change while it's read", async ({ page }) => {
  await open(page, 1440);
  const current = page.locator(".cto-rail a[aria-current]");
  await page.locator("#options").evaluate((heading) => heading.scrollIntoView());
  await expect(current).toHaveText("Options");
  await page.evaluate(() => {
    const heading = document.querySelector("#faq")!;
    const next = heading.cloneNode(true) as HTMLElement;
    next.id = "questions";
    heading.replaceWith(next);
    document.querySelector(".cto-rail a[href='#faq']")!.setAttribute("href", "#questions");
  });
  await page.locator("#questions").evaluate((heading) => heading.scrollIntoView());
  await expect(current).toHaveText("FAQ");
  await expect(current).toHaveCount(1);
});

test("reserving the rail cannot clip a two-slide carousel when room goes negative", async ({
  page,
}) => {
  await open(page, 1240, { room: true, extra: "::carousel{columns=2}\nOne\n\nTwo\n::" });
  await expect(page.locator(".cto-rail")).toBeVisible();
  expect(await reserved(page)).toBe(true);
  const [main, track, last] = await Promise.all([
    box(page, "main"),
    box(page, ".cc-track"),
    box(page, ".cc-slide:last-child"),
  ]);
  expect(track.right).toBeCloseTo(main.right, 0);
  expect(last.right).toBeCloseTo(track.right, 0);
  await expect(page.locator(".cc-controls")).toBeHidden();
});

test("the outline ignores a long code line clipped by its scrolling block", async ({ page }) => {
  await open(page, 1440, { extra: `\`\`\`\n${"long code line ".repeat(80)}\n\`\`\`` });
  const [pre, code] = await Promise.all([box(page, "pre"), box(page, "pre>code")]);
  expect(code.right).toBeGreaterThan(pre.right);
  await expect(page.locator(".cto-rail")).toBeVisible();
  expect((await box(page, ".cto-rail")).left - pre.right).toBeCloseTo(64, 0);
  expect(await reserved(page)).toBe(false);
});

test("where its column would narrow a diagram, the outline hides instead", async ({ page }) => {
  await open(page, 1100, { room: true, diagram: true });
  const rail = page.locator(".cto-rail");
  // The script has run: the scroll-spy marks the first heading even while the outline is hidden.
  await expect(rail.locator("a[aria-current]")).toHaveCount(1);
  await expect(rail).toBeHidden();
  expect(await reserved(page)).toBe(false);
  const diagram = await box(page, ".pele-diagram");
  // Without the outline's column, the diagram takes all the room the page gives it: 100vw less 3rem.
  expect(diagram.width).toBeCloseTo(1100 - 48, 0);
});

test("the outline marks the heading being read, and its links scroll to them", async ({ page }) => {
  await open(page, 1440);
  const current = page.locator(".cto-rail a[aria-current]");
  await expect(current).toHaveText("Install");
  await page.locator("#options").evaluate((heading) => heading.scrollIntoView());
  await expect(current).toHaveText("Options");
  await page.evaluate(() => scrollTo(0, 0));
  await expect(current).toHaveText("Install");
  await page.locator(".cto-rail a", { hasText: "FAQ" }).click();
  await expect(current).toHaveText("FAQ");
  await expect
    .poll(() => page.locator("#faq").evaluate((h) => Math.round(h.getBoundingClientRect().top)))
    .toBeLessThan(96);
  await expect(current).toHaveAttribute("aria-current", "location");
});

test("at the bottom of a scrolling container, the last section is the one being read", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  // A short last section never reaches the top of the container on its own.
  const markdown = `## Install\n\n${text}\n\n## Usage\n\n${text}\n\n## FAQ\n\nShort.`;
  await page.setContent(
    `<!doctype html><meta charset="utf-8"><style>body{margin:0}.scroll{height:100vh;overflow:auto}main{width:46rem;margin:auto}</style><div class="scroll"><main>${await render(markdown)}</main></div><div class="widget" style="position:fixed;bottom:0;height:40px;overflow:auto"><div style="height:200px"></div></div>`,
  );
  const current = page.locator(".cto-rail a[aria-current]");
  await expect(current).toHaveText("Install");
  await page.locator(".scroll").evaluate((scroll) => scroll.scrollTo(0, scroll.scrollHeight));
  await expect(current).toHaveText("FAQ");
  // A widget that scrolls on its own doesn't move the document.
  await page.locator(".widget").evaluate((widget) => widget.scrollTo(0, 50));
  await page.waitForTimeout(100);
  await expect(current).toHaveText("FAQ");
});

test("when the document with the outline goes, the next one's outline takes over", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  const doc = async (title: string) =>
    `<main style="width:46rem;margin:auto">${await render(`## ${title}\n\n${text}\n\n## ${title} too`)}</main>`;
  await page.setContent(
    `<!doctype html><meta charset="utf-8"><style>body{margin:0}</style>${await doc("First")}${await doc("Second")}`,
  );
  await expect(page.locator(".cto-rail").first()).toBeVisible();
  await page
    .locator("main")
    .first()
    .evaluate((main) => main.remove());
  const rail = page.locator(".cto-rail");
  await expect(rail).toHaveCount(1);
  await expect(rail).toBeVisible();
  await expect(rail.locator("a[aria-current]")).toHaveText("Second");
  // It follows the remaining document's column: it moves with it when the window narrows.
  const before = await box(page, ".cto-rail");
  await page.setViewportSize({ width: 1300, height: 800 });
  await expect.poll(async () => (await box(page, ".cto-rail")).left).toBeLessThan(before.left);
});

// 72 headings, more than a 1034px window shows, the way a long review doc reads.
const long = [
  "# Pigeon tracker handbook",
  ...Array.from({ length: 24 }, (_, i) =>
    [`## Chapter ${i + 1}`, `### Setup ${i + 1}`, `### Results ${i + 1}`]
      .map(
        (heading) =>
          `${heading}\n\nPigeons home from far away. ${"Each leg is logged. ".repeat(20)}`,
      )
      .join("\n\n"),
  ),
].join("\n\n");

async function openLong(page: Page, css = "") {
  await page.setViewportSize({ width: 1743, height: 1034 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setContent(
    `<!doctype html><meta charset="utf-8"><style>body{margin:0}main{width:46rem;margin:auto}${css}</style><main>${await render(long)}</main>`,
  );
  await expect(page.locator(".cto-rail")).toBeVisible();
}

const list = (page: Page) => page.locator(".cto-rail > ul");
// Where the marked link sits inside the list's visible part, from its top.
const markedSpot = (page: Page) =>
  page.evaluate(() => {
    const list = document.querySelector(".cto-rail > ul")!.getBoundingClientRect();
    const link = document.querySelector(".cto-rail a[aria-current]")!.getBoundingClientRect();
    return { top: link.top - list.top, bottom: list.bottom - link.bottom, height: list.height };
  });

test("a long outline reaches the bottom of the window, and only its list scrolls", async ({
  page,
}) => {
  await openLong(page);
  const [nav, title, ul] = [
    await box(page, ".cto-rail"),
    await box(page, ".cto-rail .cto-title"),
    await box(page, ".cto-rail > ul"),
  ];
  expect(nav.top).toBe(56);
  expect(nav.bottom).toBe(1034);
  expect(ul.bottom).toBe(1034);
  expect(ul.top).toBeGreaterThan(title.bottom);
  await list(page).evaluate((ul) => ul.scrollTo(0, 400));
  expect((await box(page, ".cto-rail .cto-title")).top).toBe(title.top);
});

test("a short outline ends after its last link, so it doesn't take clicks below it", async ({
  page,
}) => {
  await open(page, 1440);
  const nav = await box(page, ".cto-rail");
  expect(nav.bottom).toBeLessThan(400);
  await expect(list(page)).not.toHaveAttribute("data-more");
});

test("the list fades out at the bottom only while more links sit below", async ({ page }) => {
  await openLong(page);
  await expect(list(page)).toHaveAttribute("data-more");
  await list(page).evaluate((ul) => ul.scrollTo(0, ul.scrollHeight));
  await expect(list(page)).not.toHaveAttribute("data-more");
  await list(page).evaluate((ul) => ul.scrollTo(0, 100));
  await expect(list(page)).toHaveAttribute("data-more");
  // A window tall enough for every link has nothing below.
  await page.setViewportSize({ width: 1743, height: 2400 });
  await expect(list(page)).not.toHaveAttribute("data-more");
});

test("the list follows the section being read, bringing it a third of the way down", async ({
  page,
}) => {
  await openLong(page);
  const current = page.locator(".cto-rail a[aria-current]");
  // Near the top, the marked link is already in view, so the list stays put.
  await page.locator("#results-1").evaluate((heading) => heading.scrollIntoView());
  await expect(current).toHaveText("Results 1");
  expect(await list(page).evaluate((ul) => ul.scrollTop)).toBe(0);

  await page.locator("#chapter-14").evaluate((heading) => heading.scrollIntoView());
  await expect(current).toHaveText("Chapter 14");
  const spot = await markedSpot(page);
  expect(Math.abs(spot.top - spot.height / 3)).toBeLessThan(2);

  // A link that is still inside the list's margins doesn't move it.
  const before = await list(page).evaluate((ul) => ul.scrollTop);
  await page.locator("#setup-14").evaluate((heading) => heading.scrollIntoView());
  await expect(current).toHaveText("Setup 14");
  expect(await list(page).evaluate((ul) => ul.scrollTop)).toBe(before);

  // At the bottom of the page, the last heading is the one being read, and its link shows.
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect(current).toHaveText("Results 24");
  const end = await markedSpot(page);
  expect(end.top).toBeGreaterThanOrEqual(0);
  expect(end.bottom).toBeGreaterThanOrEqual(0);
  await expect(list(page)).not.toHaveAttribute("data-more");
});

test("the list stays where the reader put it while they point at it", async ({ page }) => {
  await openLong(page);
  await list(page).hover();
  await page.locator("#chapter-20").evaluate((heading) => heading.scrollIntoView());
  await expect(page.locator(".cto-rail a[aria-current]")).toHaveText("Chapter 20");
  await page.waitForTimeout(100);
  expect(await list(page).evaluate((ul) => ul.scrollTop)).toBe(0);
});

test("the page sets the outline's top under a fixed header, and it still reaches the bottom", async ({
  page,
}) => {
  await openLong(page, ":root{--comark-rail-top:5rem}");
  const nav = await box(page, ".cto-rail");
  expect(nav.top).toBe(80);
  expect(nav.bottom).toBe(1034);
});

test("a new current link cancels an earlier smooth follow", async ({ page }) => {
  await openLong(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => {
    for (const chapter of [20, 5]) {
      const link = document.createElement("a");
      link.href = `#chapter-${chapter}`;
      link.textContent = `Jump ${chapter}`;
      link.style.cssText = `position:fixed;left:0;top:${chapter}px`;
      document.body.append(link);
    }
  });
  await page.getByRole("link", { name: "Jump 20", exact: true }).click();
  await expect(page.locator(".cto-rail a[aria-current]")).toHaveText("Chapter 20");
  await page.getByRole("link", { name: "Jump 5", exact: true }).click();
  await expect(page.locator(".cto-rail a[aria-current]")).toHaveText("Chapter 5");
  // Let the first animation finish before checking the final destination.
  await page.waitForTimeout(1000);
  const spot = await markedSpot(page);
  expect(spot.top).toBeGreaterThanOrEqual(0);
  expect(spot.bottom).toBeGreaterThanOrEqual(0);
});

test("layout changes keep the current link visible", async ({ page }) => {
  await openLong(page);
  await page.locator("#results-10").evaluate((heading) => heading.scrollIntoView());
  await expect(page.locator(".cto-rail a[aria-current]")).toHaveText("Results 10");
  await page.setViewportSize({ width: 1743, height: 800 });
  await expect.poll(async () => (await markedSpot(page)).bottom).toBeGreaterThanOrEqual(48);
  await page.evaluate(() =>
    document.documentElement.style.setProperty("--comark-rail-top", "30rem"),
  );
  await expect.poll(async () => (await markedSpot(page)).bottom).toBeGreaterThanOrEqual(48);
});

test("keyboard focus remains visible at the fade boundary", async ({ page }) => {
  await openLong(page);
  await page.locator(".cto-rail a").first().focus();
  for (let i = 0; i < 36; i++) await page.keyboard.press("Tab");
  await expect(page.locator(".cto-rail a:focus-visible")).toHaveText("Chapter 13");
  await expect(list(page)).toHaveAttribute("data-more");
  expect(await list(page).evaluate((ul) => getComputedStyle(ul).maskImage)).toBe("none");
});

test("the title folds a long outline down to itself, and the site remembers it", async ({
  page,
}) => {
  // Served from a page of its own, so the reader's choice has storage to go in.
  const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0}main{width:46rem;margin:auto}</style><main>${await render(long)}</main>`;
  await page.route("https://comark.test/*", (route) =>
    route.fulfill({ contentType: "text/html", body: html }),
  );
  await page.setViewportSize({ width: 1743, height: 1034 });
  await page.goto("https://comark.test/one");
  const title = page.getByRole("button", { name: "On this page" });
  await expect(title).toHaveAttribute("aria-expanded", "true");
  await title.click();
  await expect(title).toHaveAttribute("aria-expanded", "false");
  await expect(list(page)).toBeHidden();
  expect((await box(page, ".cto-rail")).height).toBeLessThan(40);

  await page.goto("https://comark.test/two");
  await expect(page.getByRole("button", { name: "On this page" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(list(page)).toBeHidden();

  await page.getByRole("button", { name: "On this page" }).press("Enter");
  await expect(list(page)).toBeVisible();
  await expect(page.locator(".cto-rail a[aria-current]")).toBeInViewport();
  await page.reload();
  await expect(list(page)).toBeVisible();
});

// The shape of a long paper: numbered sections, an appendix with one wide table of estimates, and more sections and the
// references after it, long enough that the table is off screen at the top, the middle, and the last heading.
const estimates = [
  "| Outcome | Baseline mean | Short-run effect | Long-run effect | Lofts in the sample | Observations | Specification |",
  "| --- | --- | --- | --- | --- | --- | --- |",
  ...Array.from(
    { length: 14 },
    (_, i) =>
      `| Flights logged per loft per week, ring group ${i + 1} | 0.${412 + i} | 0.0${31 + i}*** (0.008) | 0.0${52 + i}*** (0.011) | 1,2${10 + i} | 48,${100 + i * 7} | Loft and week fixed effects, clustered by loft and release season |`,
  ),
].join("\n");
const paragraph = () =>
  `Pigeons home from far away. ${"Each leg is logged at the loft. ".repeat(14)}`;
const chapter = (title: string, parts: string[]) =>
  [
    `## ${title}`,
    paragraph(),
    ...parts.flatMap((part) => [`### ${part}`, paragraph(), paragraph()]),
  ].join("\n\n");
const paper = [
  "# Homing in the loft",
  chapter("1 Introduction", ["1.1 Motivation", "1.2 Related work"]),
  chapter("2 Data", ["2.1 Sources", "2.2 Sample", "2.3 Rings"]),
  chapter("3 Model", ["3.1 Setup", "3.2 The loft's problem", "3.3 Effects"]),
  chapter("4 Results", ["4.1 Flights", "4.2 Robustness", "4.3 Returns"]),
  chapter("5 Conclusion", ["5.1 Summary"]),
  chapter("A Appendix tables", ["A.1 Estimation"]),
  estimates,
  chapter("B Projections", ["B.1 Long run", "B.2 Paths", "B.3 Output"]),
  "## References",
  paragraph(),
].join("\n\n");

// Drop's room for wide blocks, so the table grows into the room right of the text where the outline sits.
async function openPaper(page: Page) {
  await page.setViewportSize({ width: 1743, height: 1034 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setContent(
    `<!doctype html><meta charset="utf-8"><style>body{margin:0}main{width:46rem;margin:auto;--comark-wide-start:calc((100vw - 100%) / 2 - 1.5rem);--comark-wide-end:calc((100vw - 100%) / 2 - 1.5rem - var(--comark-rail-width, 0px))}</style><main>${await render(paper)}</main>`,
  );
}

const overlaps = (page: Page) =>
  page.evaluate(() => {
    const nav = document.querySelector(".cto-rail")!.getBoundingClientRect();
    const table = document.querySelector("main > [data-wide]")!.getBoundingClientRect();
    return (
      table.top < nav.bottom &&
      table.bottom > nav.top &&
      table.right > nav.left &&
      table.left < nav.right
    );
  });

test("a wide table near the end hides the outline only while it passes beside it", async ({
  page,
}) => {
  await openPaper(page);
  const rail = page.locator(".cto-rail");
  const current = rail.locator("a[aria-current]");
  const main = await box(page, "main");
  // The table grows past the text into the outline's room.
  expect((await box(page, "main > [data-wide]")).right).toBeGreaterThan(main.right + 64);

  const at = async (title: string) => {
    const id = await rail
      .getByRole("link", { name: title, exact: true, includeHidden: true })
      .getAttribute("href");
    await page.locator(id!).evaluate((heading) => heading.scrollIntoView());
    await expect.poll(() => overlaps(page)).toBe(false);
    await expect(rail).toBeVisible();
    expect((await box(page, ".cto-rail")).left - main.right).toBeGreaterThanOrEqual(40);
  };
  await at("1 Introduction");
  await expect(current).toHaveText("1 Introduction");
  await at("3.2 The loft's problem");
  await expect(current).toHaveText("3.2 The loft's problem");

  const appendix = rail.getByRole("link", { name: "A.1 Estimation", exact: true });
  await appendix.click();
  await expect.poll(() => overlaps(page)).toBe(true);
  await expect(rail).toHaveAttribute("data-covered");
  await expect(rail).toBeHidden();
  // The text never moves for it.
  const now = await box(page, "main");
  expect([now.left, now.width]).toEqual([main.left, main.width]);
  expect(await reserved(page)).toBe(false);

  await at("References");
  await expect(current).toHaveText("References");
});

test("the outline stays visible over a wide table while a link has keyboard focus", async ({
  page,
}) => {
  await openPaper(page);
  const rail = page.locator(".cto-rail");
  await rail.getByRole("link").first().focus();
  await page.keyboard.press("Tab");
  await expect(rail.locator("a:focus-visible")).toHaveCount(1);

  await page.locator("main > [data-wide]").evaluate((table) => table.scrollIntoView());
  await expect(rail).toHaveAttribute("data-covered");
  await expect(rail).toBeVisible();
});

test("reopening the outline with a mouse makes way for a wide table immediately", async ({
  page,
}) => {
  await openPaper(page);
  const rail = page.locator(".cto-rail");
  const title = rail.getByRole("button", { name: "On this page" });
  await title.click();
  await expect(title).toHaveAttribute("aria-expanded", "false");
  const table = page.locator("main > [data-wide]");
  const gap = (await box(page, ".cto-rail")).bottom + 32;
  await table.evaluate(async (block, top) => {
    window.scrollBy(0, block.getBoundingClientRect().top - top);
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  }, gap);
  expect(await reserved(page)).toBe(false);
  expect(await overlaps(page)).toBe(false);

  await title.click();
  expect(await overlaps(page)).toBe(true);
  await expect(rail).toHaveAttribute("data-covered");
  await expect(rail).toBeHidden();
});

test("the outline title keeps keyboard focus over a wide table even when folded", async ({
  page,
}) => {
  await openPaper(page);
  const rail = page.locator(".cto-rail");
  const title = rail.getByRole("button", { name: "On this page" });
  await rail.getByRole("link").first().focus();
  await page.keyboard.press("Shift+Tab");
  await expect(rail.locator(".cto-title:focus-visible")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(title).toHaveAttribute("aria-expanded", "false");

  await page.locator("main > [data-wide]").evaluate((block) => block.scrollIntoView());
  await expect(rail).toHaveAttribute("data-covered");
  await expect(title).toBeVisible();
  await expect(title).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(title).toHaveAttribute("aria-expanded", "true");
  await expect(title).toBeVisible();
  await expect(title).toBeFocused();
});
