import { createHtmlRenderer } from "@comark/html";
import { expect, type Locator, test } from "@playwright/test";
import annotate, { components as annotateComponents } from "../packages/annotate/src/html.ts";
import charts, { components } from "../packages/charts/src/html.ts";
import chips, { components as chipsComponents } from "../packages/chips/src/html.ts";

// Worst-case tables a review really holds: file paths and test names, other scripts and emoji, one-letter names,
// a single row and sixty, two years of months and three days of hours, numbers from thousandths to millions, negatives,
// zeros, ties, empty cells, more series than the palette, and marks on the first and last rows.
const NAMES = [
  ["api", "web", "docs", "cli", "ui", "db", "auth", "jobs"],
  ["A", "B", "C", "D", "E", "F", "G", "H"],
  [
    "packages/annotate/src/components/ScreenshotFrame.vue",
    "e2e/annotate.e2e.ts › copies a zoomed screenshot with its marks",
    "docs/pages/getting-started/installation.md",
    "src/server/api/routes/billing/invoices/[id].get.ts",
    "packages/lint/test/cli.test.ts › exits with 1",
    "apps/web/app/(marketing)/pricing/page.tsx",
    "node_modules/.pnpm/vega@6.4.0/node_modules/vega/build/vega.module.js",
    "tests/integration/checkout-flow.spec.ts › applies a coupon",
  ],
  ["Kraków", "東京", "São Paulo", "Zürich", "القاهرة", "Reykjavík", "Москва", "Ho Chi Minh City"],
  ["🚀 launch", "🐛 bugs", "✨ features", "📦 deps", "🔥 hotfix", "📝 docs", "⚡ perf", "🧪 tests"],
  ["v0.1", "v0.2", "v0.10", "v1.0.0-beta.3", "v1.0", "v1.1", "v2.0.0-rc.1", "v2.0"],
  [
    "first contentful paint",
    "largest contentful paint",
    "time to interactive",
    "total blocking time",
    "cumulative layout shift",
    "speed index",
    "time to first byte",
    "interaction to next paint",
  ],
];
const pad = (n: number) => String(n).padStart(2, "0");
const DATES = [
  (n: number) => Array.from({ length: n }, (_, i) => String(2015 + i)),
  (n: number) =>
    Array.from(
      { length: n },
      (_, i) => `${2025 + Math.floor((i + 3) / 12)}-${pad(((i + 3) % 12) + 1)}`,
    ),
  (n: number) =>
    Array.from({ length: n }, (_, i) =>
      new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10),
    ),
  (n: number) =>
    Array.from(
      { length: n },
      (_, i) => `2026-10-${pad(20 + Math.floor(i / 24))}T${pad(i % 24)}:00`,
    ),
];
const NUMBERS: ((i: number) => number)[] = [
  (i) => 5 + ((i * 37) % 40),
  (i) => ((i * 137) % 1000) / 1000,
  (i) => 1_000_000 + ((i * 7_919_011) % 9_000_000),
  (i) => ((i * 53) % 80) - 40,
  (i) => (i * 29) % 101,
  () => 0,
  () => 50,
  (i) => (i % 7 === 3 ? 12_000 : 1 + ((i * 13) % 20)),
];
const SERIES = ["before", "after", "p95", "p99", "mobile", "desktop", "tablet", "watch"];
const MARKS = ['mark="circle" color="red"', 'mark="box"', 'mark="check" color="green"'];
const format = (value: number) =>
  Math.abs(value) >= 1000 ? value.toLocaleString("en-US") : String(value);

function chart(type: string, x: string[], series: number, kind: number, n: number) {
  const make = NUMBERS[kind]!;
  const names = SERIES.slice(0, series);
  const rows = x.map(
    (value, row) =>
      `| ${value} | ${names.map((_, column) => ((row + column + n) % 9 === 4 ? "" : format(make(row * 8 + column + n)))).join(" | ")} |`,
  );
  const marks =
    n % 2
      ? [x[0]!, x.at(-1)!].map(
          (at, i) => `:::annotation{at="${at}" ${MARKS[(n + i) % 3]}}\nA note about ${at}.\n:::`,
        )
      : [];
  // Long names turn bars sideways, as a writer would ask, and every third chart that can prints its numbers.
  const flags = [
    (type === "bar" || type === "stacked") && x.some((value) => value.length > 12) && "horizontal",
    ["bar", "stacked", "waterfall", "dumbbell"].includes(type) && n % 3 === 0 && "labels",
  ].filter(Boolean);
  return [
    `::chart{type="${type}" ${flags.map((flag) => `${flag} `).join("")}title="${n % 5 ? `${type}, case ${n}` : "Median server response time for every authenticated API route, before and after the connection-pool change (ms)"}"}`,
    `| x | ${names.join(" | ")} |`,
    `| --- |${names.map(() => " --: |").join("")}`,
    ...rows,
    ...marks,
    "::",
  ].join("\n");
}

// Each gantt bar runs one to three steps from its own row's, so bars overlap, with a milestone every fifth row, a column
// of groups on every other chart, and marks on the first and last rows of every third.
function gantt(tasks: string[], times: string[], n: number) {
  const grouped = n % 2 === 0;
  const rows = tasks.map((task, row) => {
    const end = row % 5 === 4 ? row : row + 1 + (row % 3);
    return `| ${task} |${grouped ? ` ${SERIES[row % 3]} |` : ""} ${times[row]} | ${times[end]} |`;
  });
  const marks =
    n % 3
      ? []
      : [tasks[0]!, tasks.at(-1)!].map(
          (at, i) => `:::annotation{at="${at}" ${MARKS[(n + i) % 3]}}\nA note about ${at}.\n:::`,
        );
  return [
    `::chart{type="gantt" ${n % 2 ? "labels " : ""}title="gantt, case ${n}"}`,
    `| task |${grouped ? " group |" : ""} start | end |`,
    `| --- |${grouped ? " --- |" : ""} --: | --: |`,
    ...rows,
    ...marks,
    "::",
  ].join("\n");
}

const cases: string[] = [];
for (const type of ["bar", "stacked", "dumbbell", "waterfall", "pie"])
  for (const names of NAMES)
    for (const rows of [1, 3, 8]) {
      const n = cases.length;
      const series =
        type === "pie" || type === "waterfall"
          ? 1
          : type === "dumbbell"
            ? 2
            : [1, 2, 3, 6, 8][n % 5]!;
      cases.push(chart(type, names.slice(0, rows), series, n % NUMBERS.length, n));
    }
for (const type of ["line", "area", "bar", "stacked", "waterfall"])
  for (const dates of DATES)
    for (const rows of [2, 7, 24, 60]) {
      const n = cases.length;
      const series = type === "waterfall" ? 1 : [1, 2, 3, 6, 8][n % 5]!;
      cases.push(chart(type, dates(rows), series, n % NUMBERS.length, n));
    }
for (const rows of [2, 5, 20, 60])
  for (const kind of [0, 1, 2, 3]) {
    const n = cases.length;
    const x = Array.from({ length: rows }, (_, i) =>
      format([15, 0.0137, 120_000, 7][kind]! * (i + 1) - (kind === 3 ? 50 : 0)),
    );
    cases.push(
      chart(
        "scatter",
        x.map((value) => value.replace(/(\.\d{3})\d+/, "$1")),
        [1, 2, 3, 6][n % 4]!,
        kind,
        n,
      ),
    );
  }

for (const [kind, names] of NAMES.entries())
  for (const rows of [1, 8, 60]) {
    const tasks = Array.from({ length: rows }, (_, i) =>
      i < names.length
        ? names[i]!
        : `${names[i % names.length]} ${Math.floor(i / names.length) + 1}`,
    );
    const step = [0.001, 1.5, 120_000][(kind + rows) % 3]!;
    const times = Array.from({ length: rows + 3 }, (_, i) =>
      format(Number((i * step).toPrecision(6))),
    );
    cases.push(gantt(tasks, times, cases.length));
  }
for (const dates of DATES)
  for (const rows of [2, 7, 24]) {
    const tasks = Array.from({ length: rows }, (_, i) => `${NAMES[0]![i % 8]} ${i + 1}`);
    cases.push(gantt(tasks, dates(rows + 3), cases.length));
  }

// A budget per list of names: two incomes into a hub, and a flow from it to each name, from thousandths to millions,
// with amounts on every other chart and a mark on the hub of every third.
function flow(names: string[], n: number) {
  const make = NUMBERS[[0, 1, 2, 7][n % 4]!]!;
  const outs = names.map((_, row) => make(row * 8 + n) || 1);
  const total = outs.reduce((sum, value) => sum + value, 0);
  return [
    `::chart{type="sankey" ${n % 2 ? "labels " : ""}title="sankey, case ${n}"}`,
    "| from | to | amount |",
    "| --- | --- | --: |",
    `| salary | budget | ${format(Number((total * 0.9).toPrecision(6)))} |`,
    `| side project | budget | ${format(Number((total * 0.1).toPrecision(6)))} |`,
    ...names.map((name, row) => `| budget | ${name} | ${format(outs[row]!)} |`),
    ...(n % 3 ? [] : [':::annotation{at="budget" mark="circle"}\nWhere it all goes.\n:::']),
    "::",
  ].join("\n");
}
for (const names of NAMES)
  for (const rows of [1, 3, 8]) cases.push(flow(names.slice(0, rows), cases.length));

test("hundreds of worst-case charts draw with no text colliding, clipped, or past the column", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const render = createHtmlRenderer({
    plugins: [charts(), annotate()],
    components: { ...annotateComponents, ...components },
  });
  // One document, so the shared styles and scripts come once; each case is one figure, in order.
  const body = await render(cases.join("\n\n"));
  await page.route("**/fixture/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8"><style>main{width:720px}</style><main>${body}</main>`,
    }),
  );
  await page.goto("/fixture/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("figure.cch")).toHaveCount(cases.length);

  const problems = await page.evaluate(() => {
    const found: string[] = [];
    for (const [index, section] of document.querySelectorAll("figure.cch").entries()) {
      const where = `case ${index}`;
      const svg = section.querySelector(".cch-plot svg");
      if (!svg) {
        found.push(`${where}: not drawn`);
        continue;
      }
      const box = svg.getBoundingClientRect();
      if (box.width > section.querySelector(".cch-plot")!.getBoundingClientRect().width + 1)
        found.push(`${where}: ${Math.round(box.width)}px, wider than its card`);
      const texts = [...svg.querySelectorAll("text")]
        .filter((text) => text.textContent?.trim() && text.getAttribute("opacity") !== "0")
        .map((text) => ({
          text: text.textContent!.trim(),
          rect: text.getBoundingClientRect(),
          // Angled labels have axis-aligned boxes that overlap where the glyphs don't.
          angled: /rotate\((?!0\))/.test(text.getAttribute("transform") ?? ""),
        }));
      for (const { text, rect } of texts) {
        if (text.includes("items omitted")) found.push(`${where}: dropped rows`);
        if (
          rect.left < box.left - 1 ||
          rect.right > box.right + 1 ||
          rect.top < box.top - 1 ||
          rect.bottom > box.bottom + 1
        )
          found.push(`${where}: "${text}" is clipped`);
      }
      for (const [i, a] of texts.entries())
        for (const b of texts.slice(i + 1)) {
          if (a.angled && b.angled) continue;
          const apart = Math.max(
            b.rect.left - a.rect.right,
            a.rect.left - b.rect.right,
            b.rect.top - a.rect.bottom,
            a.rect.top - b.rect.bottom,
          );
          if (apart < 3)
            found.push(`${where}: "${a.text}" and "${b.text}" are ${apart.toFixed(1)}px apart`);
        }
      const frame = section.querySelector(".ca-frame")?.getBoundingClientRect();
      for (const mark of frame ? section.querySelectorAll(".ca-mark") : []) {
        const rect = mark.getBoundingClientRect();
        if (
          rect.left < frame!.left - 1 ||
          rect.right > frame!.right + 1 ||
          rect.top < frame!.top - 1 ||
          rect.bottom > frame!.bottom + 1
        )
          found.push(`${where}: a mark sits outside the chart`);
      }
    }
    return found;
  });
  expect(problems).toEqual([]);
});

test("a chart beside a link draws no rule or card, light and dark", async ({ page }) => {
  const render = createHtmlRenderer({
    plugins: [charts(), chips({ download: false })],
    components: { ...components, ...chipsComponents },
  });
  const body = await render(
    '::chart{title="Pigeons"}\n| day | pigeons |\n| --- | --: |\n| Monday | 3 |\n| Friday | 14 |\n::\n\nSee [Vite](https://vite.dev).',
  );
  await page.route("**/fixture/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8"><main>${body}</main>`,
    }),
  );
  await page.goto("/fixture/", { waitUntil: "domcontentloaded" });
  const figure = page.locator("figure.cch");
  await expect(page.locator("main a").first()).toHaveCSS("border-top-left-radius", "6px");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect(figure).toHaveCSS("border-top-width", "0px");
    await expect(figure).toHaveCSS("border-left-width", "0px");
    await expect(figure).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  }
});

test("a chart keeps its drawn width in a wide column and shrinks in a narrow one", async ({
  page,
}) => {
  const render = createHtmlRenderer({ plugins: [charts()], components });
  const body = await render(
    '::chart{title="Pigeons"}\n| day | pigeons |\n| --- | --: |\n| Monday | 3 |\n| Friday | 14 |\n::',
  );
  const width = async (column: number) => {
    await page.route("**/fixture/", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><meta charset="utf-8"><main style="width:${column}px">${body}</main>`,
      }),
    );
    await page.goto("/fixture/", { waitUntil: "domcontentloaded" });
    const box = await page.locator(".cch-plot>svg").boundingBox();
    await page.unroute("**/fixture/");
    return Math.round(box!.width);
  };
  expect(await width(1280)).toBe(744);
  expect(await width(480)).toBe(480);
});

test("a wrapped chart caption stays clear of the focused Copy button", async ({ page }) => {
  const render = createHtmlRenderer({ plugins: [charts()], components });
  const title =
    "Pigeons from Monday through Friday were monitored during the busiest hours of the study";
  const body = await render(
    `::chart{title="${title}"}\n| day | pigeons |\n| --- | --: |\n| Monday | 3 |\n| Friday | 14 |\n::`,
  );
  await page.setContent(`<main style="width:380px">${body}</main>`);
  const copy = page.locator(".cch-copy-main");
  await copy.focus();
  await expect(copy).toBeFocused();
  const toolbar = page.locator(".cch-bar");
  await expect(toolbar).toHaveCSS("opacity", "1");

  const caption = page.locator(".cch > figcaption");
  const lines = await caption.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getClientRects().length;
  });
  expect(lines).toBeGreaterThan(1);
  const textBox = (await caption.boundingBox())!;
  const barBox = (await toolbar.boundingBox())!;
  expect(textBox.x + textBox.width).toBeLessThanOrEqual(barBox.x);
});

test("the Copy menu fits inside a narrow right-to-left viewport", async ({ page }) => {
  const width = 336;
  await page.setViewportSize({ width, height: 600 });
  const render = createHtmlRenderer({ plugins: [charts()], components });
  const body = await render(
    '::chart{title="Pigeons"}\n| day | pigeons |\n| --- | --: |\n| Monday | 3 |\n| Friday | 14 |\n::',
  );
  await page.setContent(`<!doctype html><main dir="rtl" style="width:320px">${body}</main>`);
  const more = page.getByRole("button", { name: "More ways to copy" });
  await more.focus();
  await more.press("Enter");
  const menu = page.getByRole("menu");
  await expect(menu).toBeInViewport({ ratio: 1 });
  await expect(menu.getByRole("menuitem", { name: /Table/ })).toBeFocused();
  await expect(menu.getByRole("menuitem", { name: /Markdown/ })).toBeInViewport({ ratio: 1 });
});

test("Copy feedback does not move the plot or resize a wrapped caption", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const render = createHtmlRenderer({ plugins: [charts()], components });
  const body = await render(
    '::chart{title="Monthly pigeon counts in the city center"}\n| day | pigeons |\n| --- | --: |\n| Monday | 3 |\n| Friday | 14 |\n::',
  );
  await page.route("**/fixture/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8"><main style="width:320px">${body}</main>`,
    }),
  );
  await page.goto("/fixture/", { waitUntil: "domcontentloaded" });
  const copy = page.getByRole("button", { name: "Copy the chart as an image" });
  await copy.focus();
  await expect(page.locator(".cch-bar")).toHaveCSS("opacity", "1");
  const caption = page.locator(".cch > figcaption");
  const plot = page.locator(".cch-plot");
  const captionBox = await caption.boundingBox();
  const plotBox = await plot.boundingBox();
  await copy.click();
  const status = page.getByRole("status");
  await expect(status).toHaveText("Copied as image");
  await expect(status).toBeInViewport({ ratio: 1 });
  expect(await caption.boundingBox()).toEqual(captionBox);
  expect(await plot.boundingBox()).toEqual(plotBox);
});

test("a chart copies as an image in the page's colors, and its data as a table or Markdown", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const render = createHtmlRenderer({ plugins: [charts()], components });
  const body = await render(
    '::chart{title="Pigeons" description="RooftopPigeonCountByWeekday"}\n| day | pigeons |\n| --- | --: |\n| Monday | 3 |\n| Friday | 14 |\n::',
  );
  // A theme color only the page's rules give the bars, so a copy that missed them would draw Flint's own.
  await page.route("**/fixture/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8"><style>:root{--comark-chart-1:rgb(255,0,0)}.cch>figcaption{color:rgb(0,0,255)!important}.cch-description{color:rgb(0,255,0)!important;width:6em;overflow-wrap:anywhere}</style><main>${body}</main>`,
    }),
  );
  await page.goto("/fixture/", { waitUntil: "domcontentloaded" });
  const figure = page.locator("figure.cch");
  const copy = page.getByRole("button", { name: "Copy the chart as an image" });
  const bar = page.locator(".cch-bar");
  await expect(bar).toHaveCSS("opacity", "0");
  await figure.hover();
  await expect(bar).toHaveCSS("opacity", "1");

  await copy.click();
  await expect(page.locator(".cch-status")).toHaveText("Copied as image");
  const image = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const bitmap = await createImageBitmap(await item!.getType("image/png"));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    const rows = new Set<number>();
    let [red, title, description] = [0, 0, 0];
    for (let index = 0; index < data.length; index += 4) {
      const [r, g, b] = [data[index]!, data[index + 1]!, data[index + 2]!];
      if (r > 240 && g < 20 && b < 20) red++;
      if (r < 20 && g < 20 && b > 240) title++;
      if (r < 20 && g > 240 && b < 20) {
        description++;
        rows.add(Math.floor(index / 4 / bitmap.width));
      }
    }
    return {
      width: bitmap.width,
      height: bitmap.height,
      red,
      title,
      description,
      rows: Math.max(...rows) - Math.min(...rows),
    };
  });
  const plot = await page.locator(".cch-plot>svg").boundingBox();
  const caption = await page.locator(".cch>figcaption").boundingBox();
  expect(image.width).toBe(Math.round((plot!.width + 32) * 2));
  expect(image.red).toBeGreaterThan(1000);
  // The title and description sit over the plot in the copy, as far above it as on the page.
  expect(image.height).toBe(Math.round((plot!.y + plot!.height - caption!.y + 32) * 2));
  expect(image.title).toBeGreaterThan(50);
  expect(image.description).toBeGreaterThan(50);
  // A single word wraps across lines. Its green ink must span more than one 20px line at 2x.
  expect(image.rows).toBeGreaterThan(40);

  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  const more = page.getByRole("button", { name: "More ways to copy" });
  await more.click();
  await expect(page.getByRole("menuitem")).toHaveCount(2);
  await expect(page.getByRole("menuitem", { name: /Table/ })).toBeFocused();
  await page.getByRole("menuitem", { name: /Table/ }).click();
  await expect(page.locator(".cch-status")).toHaveText("Copied as table");
  expect(await clipboard()).toBe("day\tpigeons\nMonday\t3\nFriday\t14");
  await expect(more).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("End");
  await expect(page.getByRole("menuitem", { name: /Markdown/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeHidden();
  expect(await clipboard()).toBe(
    "| day | pigeons |\n| --- | --- |\n| Monday | 3 |\n| Friday | 14 |",
  );
});

test("a marked chart copies current paint and content after hover prepares an image", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const render = createHtmlRenderer({ plugins: [charts()], components });
  const body = await render(
    '::chart{horizontal title="Pigeons"}\n| day | pigeons |\n| --- | --: |\n| Monday | 3 |\n| Friday | 14 |\n:::annotation{at="Monday" mark="circle" color="#00ff00" side="right"}\nFirst note.\n:::\n::',
  );
  await page.route("**/fixture/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8"><style>:root{--comark-chart-1:rgb(255,0,0)}</style><main>${body}</main>`,
    }),
  );
  await page.goto("/fixture/", { waitUntil: "domcontentloaded" });
  const figure = page.locator(".cch-marked .ca-screenshot");
  await figure.hover();
  await expect(figure.locator(".ca-overlay")).toHaveAttribute("src", /^blob:/);
  const image = (cached = false) =>
    page.evaluate(async (cached) => {
      const blob = cached
        ? await fetch(document.querySelector<HTMLImageElement>(".ca-overlay")!.src).then(
            (response) => response.blob(),
          )
        : await (await navigator.clipboard.read())[0]!.getType("image/png");
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      let red = 0;
      let blue = 0;
      let green = 0;
      for (let index = 0; index < data.length; index += 4) {
        if (data[index]! > 240 && data[index + 1]! < 20 && data[index + 2]! < 20) red++;
        if (data[index]! < 20 && data[index + 1]! < 20 && data[index + 2]! > 240) blue++;
        if (data[index]! < 20 && data[index + 1]! > 240 && data[index + 2]! < 20) green++;
      }
      const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))].join(",");
      const { height } = bitmap;
      bitmap.close();
      return { red, blue, green, hash, height };
    }, cached);
  const initial = await image(true);
  expect(initial.red).toBeGreaterThan(1000);
  expect(initial.green).toBeGreaterThan(100);
  const key = () =>
    figure.evaluate((node) => {
      const { width, height } = node.getBoundingClientRect();
      return [Math.round(width), Math.round(height), getComputedStyle(node).color];
    });
  const before = await key();
  await figure.evaluate((node) => node.style.setProperty("--comark-chart-1", "rgb(0,0,255)"));
  expect(await key()).toEqual(before);
  const copy = page.getByRole("button", { name: "Copy the chart as an image" });
  await copy.click();
  await expect(page.locator(".cch-status")).toHaveText("Copied as image");
  const themed = await image();
  expect(themed.blue).toBeGreaterThan(1000);
  expect(themed.red).toBe(0);
  expect(themed.green).toBeGreaterThan(100);
  expect(themed.hash).not.toBe(initial.hash);
  // The hover image is the marked plot alone; the copy adds the chart's title above it.
  expect(themed.height).toBeGreaterThan(initial.height);

  // Each edit leaves the old cache key intact, but must change the next copy's pixels.
  let previous = themed.hash;
  for (const change of ["svg", "mark", "note"]) {
    await figure.evaluate((node, change) => {
      if (change === "svg") node.querySelector(".ca-frame>svg text")!.textContent = "Edited";
      if (change === "mark") node.querySelector<HTMLElement>(".ca-mark")!.style.left = "50%";
      if (change === "note") node.querySelector(".ca-callout>div")!.textContent = "Other note.";
    }, change);
    expect(await key()).toEqual(before);
    await expect(page.locator(".cch-status")).toHaveText("");
    await copy.click();
    await expect(page.locator(".cch-status")).toHaveText("Copied as image");
    const current = await image();
    expect(current.hash, change).not.toBe(previous);
    previous = current.hash;
  }
});

test("a side note on a chart narrower than its card starts where its arrow ends", async ({
  page,
}) => {
  const render = createHtmlRenderer({ plugins: [charts()], components });
  const chart = (side: string) =>
    `::chart{labels title="Minutes to the first review comment"}\n| team | minutes |\n| --- | --: |\n| frontend | 38 |\n| backend | 64 |\n| design | 12 |\n:::annotation{mark="line" value="45" color="red" side="${side}"}\nTeam goal: 45 min.\n:::\n::`;
  const body = await render(`${chart("right")}\n\n${chart("left")}`);
  await page.route("**/fixture/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8"><main style="max-width:768px;margin:auto">${body}</main>`,
    }),
  );
  await page.goto("/fixture/", { waitUntil: "domcontentloaded" });
  const gaps = await page.locator("figure.cch").evaluateAll((figures) =>
    figures.map((figure) => {
      const arrow = figure.querySelector(".ca-arrow")!.getBoundingClientRect();
      const note = figure.querySelector(".ca-callout")!.getBoundingClientRect();
      return Math.round(
        Math.min(Math.abs(note.left - arrow.right), Math.abs(arrow.left - note.right)),
      );
    }),
  );
  expect(gaps).toEqual([0, 0]);
});

// A stacked chart clips its bars to round their ends, by id. The original sits hidden while it's zoomed, and a hidden
// clip path clips everything away, so the copy must keep clip paths of its own.
test("a zoomed chart draws its bars, stacked and grouped", async ({ page }) => {
  const render = createHtmlRenderer({ plugins: [charts()], components });
  const body = await render(
    [
      '::chart{type="stacked" horizontal title="Pigeons"}\n| Loft | Home | Away |\n| --- | --: | --: |\n| North | 90 | 9 |\n| South | 0 | 100 |\n:::annotation{at="North" series="Away" color="red" side="top"}\nStill flying\n:::\n::',
      '::chart{type="grouped" title="Weeks"}\n| Week | North | South |\n| --- | --: | --: |\n| 1 | 30 | 32 |\n| 2 | 40 | 40 |\n:::annotation{at="1" series="North" color="red"}\nA late return\n:::\n::',
    ].join("\n\n"),
  );
  await page.route("**/fixture/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8"><main style="max-width:768px;margin:auto">${body}</main>`,
    }),
  );
  await page.goto("/fixture/", { waitUntil: "domcontentloaded" });
  // Counts the pixels of a bar's color in a screenshot of an element.
  const painted = async (element: Locator, color: string) => {
    const png = (await element.screenshot()).toString("base64");
    return page.evaluate(
      async ({ png, color }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${png}`;
        await image.decode();
        const canvas = new OffscreenCanvas(image.width, image.height);
        const context = canvas.getContext("2d")!;
        context.drawImage(image, 0, 0);
        const rgb = color.match(/\d+/g)!.slice(0, 3).map(Number);
        const data = context.getImageData(0, 0, image.width, image.height).data;
        let count = 0;
        for (let at = 0; at < data.length; at += 4)
          if (rgb.every((value, i) => Math.abs(data[at + i]! - value) < 8)) count++;
        return count;
      },
      { png, color },
    );
  };
  const stages = page.locator("figure.cch [data-zoom]");
  await expect(stages).toHaveCount(2);
  for (const stage of await stages.all()) {
    const color = await stage
      .locator(".mark-rect path")
      .last()
      .evaluate((bar) => getComputedStyle(bar).fill);
    expect(await painted(stage, color)).toBeGreaterThan(1000);
    await stage.click();
    const zoomed = page.locator(".cz-item");
    await expect(zoomed).toBeVisible();
    await page.waitForFunction(() =>
      document
        .querySelector(".cz-dialog")!
        .getAnimations({ subtree: true })
        .every((animation) => animation.playState !== "running"),
    );
    expect(await painted(zoomed, color)).toBeGreaterThan(1000);
    await page.keyboard.press("Escape");
    await expect(zoomed).toHaveCount(0);
  }
});
