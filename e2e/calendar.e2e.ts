import { createHtmlRenderer } from "@comark/html";
import { expect, test } from "@playwright/test";
import calendar, { components } from "../packages/calendar/src/html.ts";
import quiz, { components as quizzes } from "../packages/quiz/src/html.ts";
import { fixture } from "./helpers.ts";

const render = createHtmlRenderer({
  plugins: [calendar(), quiz()],
  components: { ...components, ...quizzes },
});
const week = `::calendar{tz="Europe/Madrid" lang="es"}
:::event{#later at="2026-12-17" title="Notebook" status="Idea"}
Pencil.
:::
:::event{#proof at="2026-12-17T17:23" title="Proof" status="Por aprobar"}
[Print](/print)

![First](/pond.svg)
![Second](/pond-fence.svg)

#footer
::::poll{#print-choice}
Which?

- [ ] Blue
- [ ] Red
::::
:::
:::event{at="2026-12-17T08:30" title="Ink"}
Navy.
:::
:::event{#cover at="2027-01-01" title="Cover"}
Next year.
:::
::`;

test("keeps the original vote, links and focus while changing event and week", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-14T23:30:00Z"));
  await fixture(page, await render(week), "main{width:1200px}img{max-width:100%}");
  await expect(page.locator(".ccal-title")).toHaveText(["Ink", "Proof", "Notebook"]);
  await expect(page.locator(".ccal-date[aria-current]")).toContainText("15");
  const card = page.locator(".ccal-card").nth(1);
  await card.press("Enter");
  await expect(card).toBeFocused();
  await expect(card.locator("img")).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Print" })).toHaveAttribute("href", "/print");
  await page.evaluate(() =>
    document.dispatchEvent(
      new CustomEvent("comark-quiz:state", { detail: { answers: {}, voting: { open: true } } }),
    ),
  );
  await page.locator(".cqz-option", { hasText: "Blue" }).click();
  const poll = page.locator('[data-quiz-id="print-choice"]');
  await expect(poll).toHaveAttribute("data-state", "voted");
  await page.getByRole("button", { name: "Evento siguiente" }).click();
  await expect(page.locator("#later")).toBeVisible();
  await page.getByRole("button", { name: "Semana siguiente" }).click();
  await expect(page.locator(".ccal-empty")).toHaveCount(7);
  await page.getByRole("button", { name: "Semana siguiente" }).click();
  await expect(page.locator("#cover")).toBeVisible();
  await expect(page.getByRole("button", { name: "Semana anterior" })).toBeFocused();
  await poll.dispatchEvent("comark:reveal", { bubbles: true });
  await expect(poll).toBeVisible();
  await expect(poll).toHaveAttribute("data-state", "voted");
  await expect(card).toHaveAttribute("aria-pressed", "true");
});

test("on narrow screens a free day clears the pane and a deep link restores it", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-17T06:00:00Z"));
  await page.setViewportSize({ width: 360, height: 800 });
  await fixture(page, await render(week), "img{max-width:100%}");
  await expect(page.locator(".ccal-date")).toHaveCount(7);
  await page.locator(".ccal-date").first().click();
  await expect(page.getByText("Libre", { exact: true }).filter({ visible: true })).toHaveCount(1);
  await expect(page.locator(".ccal-event:visible")).toHaveCount(0);
  await page.evaluate(() => {
    location.hash = "cover";
  });
  await expect(page.locator("#cover")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("without scripts every event and its links are visible", async ({ page }) => {
  await fixture(page, (await render(week)).replace(/<script>[\s\S]*?<\/script>/g, ""));
  await expect(page.locator(".ccal-event:visible")).toHaveCount(4);
  await expect(page.getByRole("link", { name: "Print" })).toBeVisible();
  await expect(page.locator('[data-quiz-id="print-choice"]')).toHaveCount(1);
});

test("opening and following a link scrolls the referenced week into view", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-17T06:00:00Z"));
  const body = await render(week);
  await page.route("**/weeks/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8"><a href="#proof">View proof</a>
        <main style="margin-top:200vh">${body}</main>`,
    }),
  );
  await page.goto("/weeks/#cover");
  await expect(page.locator("#cover")).toBeInViewport();
  await page.getByText("View proof").click();
  await expect(page.locator("#proof")).toBeInViewport();
});
