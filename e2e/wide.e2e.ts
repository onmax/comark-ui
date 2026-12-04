import { createHtmlRenderer } from "@comark/html";
import { expect, type Page, test } from "@playwright/test";
import comarkUi from "../packages/ui/src/html.ts";

const render = createHtmlRenderer(
  comarkUi({
    chips: { download: false },
    badge: { download: false },
    icon: { fetch: false },
    diagrams: { draw: false },
  }),
);

const flowchart = `\`\`\`mermaid
flowchart LR
  A[Module] -->|"addTemplate()"| B["nuxt.options.build.templates<br/>stored, not run"]
  B -->|"generateApp() at startup<br/>runs getContents"| C["nuxt.vfs<br/>text in memory"]
  C --> D["Vite loads #build/..."]
\`\`\``;
const small = "```mermaid\nflowchart TD\n  A --> B\n```";
const compare =
  "## Checkout\n\n::compare\n![Before](https://example.com/a.png)\n![After](https://example.com/b.png)\n::";
const slider = compare.replace("::compare", '::compare{mode="slider"}');

// A 46rem column in a 1440px window, the way a docs page or a review doc lays out its text.
async function column(page: Page, room?: { start: string; end: string }, comparison = compare) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const style = room ? `--comark-wide-start:${room.start};--comark-wide-end:${room.end};` : "";
  await page.setContent(
    `<!doctype html><meta charset="utf-8"><main style="width:46rem;margin:auto;${style}">${await render(
      [flowchart, small, comparison].join("\n\n"),
    )}</main>`,
  );
}

const widths = (page: Page) =>
  page.evaluate(() => {
    const main = document.querySelector("main")!.getBoundingClientRect();
    const [long, short] = [...document.querySelectorAll<HTMLElement>(".pele-diagram")];
    const svg = long!.querySelector("svg")!.getBoundingClientRect();
    const box = (node: Element) => node.getBoundingClientRect();
    return {
      main: main.width,
      center: main.left + main.width / 2,
      long: box(long!),
      svg: svg.width,
      natural: Number(long!.querySelector("svg")!.getAttribute("width")),
      short: box(short!).width,
      shortSvg: short!.querySelector("svg")!.getBoundingClientRect().width,
      shortNatural: Number(short!.querySelector("svg")!.getAttribute("width")),
      compare: box(document.querySelector(".ca-compare")!).width,
      // comark-links wraps the heading with its anchor.
      heading: box(document.querySelector(".cl-heading")!),
      title: box(document.querySelector("h2")!).left,
      compareLeft: box(document.querySelector(".ca-compare")!).left,
    };
  });

test("wide blocks keep to the column until the page gives them room", async ({ page }) => {
  await column(page);
  const narrow = await widths(page);
  expect(narrow.long.width).toBe(narrow.main);
  expect(narrow.compare).toBe(narrow.main);
  expect(narrow.heading.width).toBe(narrow.main);
  // A small diagram keeps its own size instead of growing to the scroll threshold.
  expect(narrow.shortSvg).toBeCloseTo(narrow.shortNatural, 0);
});

test("a wide diagram grows to its own width, centered on the column, and a compare to the maximum", async ({
  page,
}) => {
  const side = "calc((100vw - 100%) / 2 - 1.5rem)";
  await column(page, { start: side, end: side });
  const wide = await widths(page);
  expect(wide.svg).toBeCloseTo(wide.natural, 0);
  expect(wide.long.width).toBeGreaterThan(wide.main);
  expect(wide.long.left + wide.long.width / 2).toBeCloseTo(wide.center, 0);
  expect(wide.compare).toBe(72 * 16);
  expect(wide.compareLeft + wide.compare / 2).toBeCloseTo(wide.center, 0);
  // The heading above the compare is its title, so it spans the same width from the same edge.
  expect(wide.heading.width).toBe(wide.compare);
  expect(wide.heading.left).toBe(wide.compareLeft);
  expect(wide.title).toBe(wide.compareLeft);
  expect(wide.short).toBe(wide.main);
});

test("a slider and its heading stay aligned in the column even with room to widen", async ({
  page,
}) => {
  const side = "calc((100vw - 100%) / 2 - 1.5rem)";
  await column(page, { start: side, end: side }, slider);
  const layout = await widths(page);
  const columnLeft = layout.center - layout.main / 2;
  expect(layout.compare).toBe(layout.main);
  expect(layout.compareLeft).toBe(columnLeft);
  expect(layout.heading.width).toBe(layout.main);
  expect(layout.heading.left).toBe(columnLeft);
  expect(layout.title).toBe(columnLeft);
});

test("with room on one side only, a wide diagram keeps its size and moves toward it", async ({
  page,
}) => {
  // A panel covers the space after the column, as in a review app with its comments open.
  await column(page, { start: "calc((100vw - 100%) / 2 - 1.5rem)", end: "0px" });
  const wide = await widths(page);
  // It ends where the column ends and takes all the room before it, 1.5rem from the window's edge.
  expect(wide.long.right).toBeCloseTo(wide.center + wide.main / 2, 0);
  expect(wide.long.left).toBeCloseTo(24, 0);
});

test("on a phone, where the room a page works out comes to less than nothing, wide blocks keep to the column", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const side = "calc((100vw - 100%) / 2 - 1.5rem)";
  await page.setContent(
    `<!doctype html><meta charset="utf-8"><style>body{margin:0}</style><main style="margin:0 .5rem;--comark-wide-start:${side};--comark-wide-end:${side}">${await render(
      [flowchart, compare].join("\n\n"),
    )}</main>`,
  );
  const {
    main,
    long,
    compare: shown,
    overflow,
  } = await page.evaluate(() => {
    const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
    return {
      main: box("main"),
      long: box(".pele-diagram"),
      compare: box(".ca-compare"),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  for (const block of [long, shown]) {
    expect(block.left).toBeCloseTo(main.left, 0);
    expect(block.width).toBeCloseTo(main.width, 0);
  }
  expect(overflow).toBe(0);
});
