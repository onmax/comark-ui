import { createHtmlRenderer } from "@comark/html";
import { expect, type Locator, type Page, test } from "@playwright/test";
import quiz, { components } from "../packages/quiz/src/html.ts";

const render = createHtmlRenderer({ plugins: [quiz()], components });

// The docs site's own images, so the cards have real pictures to crop.
const album = (props: string) => `::question${props}
Which screenshot shows the fix?

- [x] ![The page after the change](/after.png) After
  > It has the fix.
- [ ] ![The page before the change](/before.png) Before
  > It doesn't.
- [ ] ![A dashboard of charts](/dashboard.png) Dashboard
  > Another page.
- [ ] Just words
  > Not a picture.
::`;

const open = async (page: Page, markdown: string, width: number) => {
  const html = await render(markdown);
  await page.goto("/no-such-page");
  await page.setContent(
    `<!doctype html><html lang="en"><body style="width:${width}px;margin:0">${html}</body></html>`,
  );
  await page
    .locator(".cqz-picture img")
    .first()
    .evaluate((img: HTMLImageElement) => img.decode());
};
// A real click at the middle of a part, even when the label overlay is the hit target.
const tap = async (part: Locator) => {
  const box = (await part.boundingBox())!;
  await part.page().mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};
const cards = (page: Page) => page.locator(".cqz-option");
const columnsOf = (page: Page) =>
  page.locator(".cqz-options").evaluate((element) => {
    const tops = [...element.querySelectorAll(".cqz-option")].map((option) =>
      Math.round(option.getBoundingClientRect().top),
    );
    return tops.filter((top) => top === tops[0]).length;
  });

test("cards sit in the grid, every picture cropped to one shape", async ({ page }) => {
  await open(page, album("{#cards columns=3}"), 760);
  expect(await columnsOf(page)).toBe(3);
  const boxes = await page
    .locator(".cqz-picture")
    .evaluateAll((all) =>
      all.map((picture) => [
        picture.getBoundingClientRect().width,
        picture.getBoundingClientRect().height,
      ]),
    );
  for (const [width, height] of boxes) expect(width! / height!).toBeCloseTo(4 / 3, 1);
  const image = page.locator(".cqz-picture img").first();
  expect(await image.evaluate((img) => getComputedStyle(img).objectFit)).toBe("cover");
});

test("columns drop as the block narrows, by its own width and not the window's", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await open(page, album("{#cards columns=4}"), 900);
  expect(await columnsOf(page)).toBe(4);
  await page.locator("body").evaluate((body) => (body.style.width = "560px"));
  expect(await columnsOf(page)).toBe(3);
  await page.locator("body").evaluate((body) => (body.style.width = "420px"));
  expect(await columnsOf(page)).toBe(2);
  await page.locator("body").evaluate((body) => (body.style.width = "300px"));
  expect(await columnsOf(page)).toBe(1);
  const widths = await page
    .locator(".cqz-option")
    .evaluateAll((all) => all.map((o) => o.getBoundingClientRect().width));
  for (const width of widths) expect(width).toBeGreaterThan(200);
});

test("a click anywhere on a card, its picture or its caption included, picks it", async ({
  page,
}) => {
  await open(page, album("{#cards columns=2 shuffle=false}"), 700);
  const radios = page.getByRole("radio");
  await tap(cards(page).nth(1).locator(".cqz-picture"));
  await expect(radios.nth(1)).toBeChecked();
  await expect(cards(page).nth(1)).toHaveAttribute("data-state", "selected");
  await tap(cards(page).nth(2).locator(".cqz-label"));
  await expect(radios.nth(2)).toBeChecked();
  await expect(radios.nth(1)).not.toBeChecked();
  const box = (await cards(page).nth(3).boundingBox())!;
  await page.mouse.click(box.x + box.width - 4, box.y + box.height - 4);
  await expect(radios.nth(3)).toBeChecked();
});

test("a caption link navigates without selecting the card", async ({ page }) => {
  const markdown = album("{#cards columns=2 shuffle=false}").replace(
    "/after.png) After",
    "/after.png) [Reference](#reference) After",
  );
  await open(page, markdown, 700);
  await page.locator("body").evaluate((body) => {
    const reference = document.createElement("p");
    reference.id = "reference";
    reference.textContent = "The reference";
    body.append(reference);
  });
  const radio = page.getByRole("radio").first();
  await tap(page.getByRole("link", { name: "Reference" }));
  await expect(page).toHaveURL(/#reference$/);
  await expect(radio).not.toBeChecked();
  const picture = cards(page).first().locator(".cqz-picture");
  await picture.scrollIntoViewIfNeeded();
  await tap(picture);
  await expect(radio).toBeChecked();
});

test("a picked card has a thicker border and the filled mark, not a color alone", async ({
  page,
}) => {
  await open(page, album("{#cards columns=2 shuffle=false multiple}"), 700);
  const card = cards(page).first();
  const before = await card.evaluate((element) => getComputedStyle(element).boxShadow);
  await tap(card.locator(".cqz-picture"));
  await expect(card).toHaveAttribute("data-state", "selected");
  expect(await card.evaluate((element) => getComputedStyle(element).boxShadow)).not.toBe(before);
  await expect(card.locator(".cqz-mark")).toHaveCSS("opacity", "1");
  await tap(card.locator(".cqz-picture"));
  await expect(card).toHaveAttribute("data-state", "idle");
});

test("the keyboard picks a card, and the focused card shows a ring", async ({ page }) => {
  await open(page, album("{#cards columns=2 shuffle=false multiple}"), 700);
  await page.keyboard.press("Tab");
  const first = page.getByRole("checkbox").first();
  await expect(first).toBeFocused();
  expect(
    await cards(page)
      .first()
      .evaluate((element) => getComputedStyle(element).boxShadow),
  ).not.toBe("none");
  await page.keyboard.press("Space");
  await expect(first).toBeChecked();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await expect(page.getByRole("checkbox").nth(1)).toBeChecked();
});

test("radio cards move the pick with the arrow keys", async ({ page }) => {
  await open(page, album("{#cards columns=2 shuffle=false}"), 700);
  await page.getByRole("radio").first().focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio").nth(1)).toBeChecked();
  await expect(cards(page).nth(1)).toHaveAttribute("data-state", "selected");
});

test("Check grades a card question and shows its reason in the card", async ({ page }) => {
  await open(page, album("{#cards columns=2 shuffle=false}"), 700);
  await tap(cards(page).nth(1).locator(".cqz-picture"));
  await page.getByRole("button", { name: "Check" }).click();
  await expect(cards(page).nth(1)).toHaveAttribute("data-state", "incorrect");
  await expect(cards(page).nth(1).getByText("It doesn't.")).toBeVisible();
  await page.getByRole("button", { name: "Show answer" }).click();
  await expect(cards(page).first()).toHaveAttribute("data-state", "revealed");
  await expect(cards(page).first().getByText("Correct answer")).toBeVisible();
});

test("a poll card shows its detail and its results, with a host", async ({ page }) => {
  await open(
    page,
    `::poll{#p columns=2}
Which one?

- [ ] ![The page after the change](/after.png) After {recommended}
  > The one with the fix.
- [ ] ![The page before the change](/before.png) Before
::`,
    700,
  );
  await expect(page.getByText("The one with the fix.")).toBeVisible();
  await page.evaluate(() =>
    document.dispatchEvent(
      new CustomEvent("comark-quiz:state", { detail: { answers: {}, voting: { open: true } } }),
    ),
  );
  await tap(cards(page).nth(1).locator(".cqz-picture"));
  await expect(cards(page).nth(1)).toHaveAttribute("data-state", "voted");
  await page.evaluate(() =>
    document.dispatchEvent(
      new CustomEvent("comark-quiz:state", {
        detail: {
          answers: {
            p: {
              choice: [document.querySelectorAll(".cqz-option")[1]!.getAttribute("data-key")],
              correct: null,
            },
          },
          results: {
            p: {
              total: 2,
              counts: Object.fromEntries(
                [...document.querySelectorAll(".cqz-option")].map((o) => [
                  o.getAttribute("data-key"),
                  1,
                ]),
              ),
            },
          },
          voting: { open: true },
        },
      }),
    ),
  );
  await expect(page.locator(".cqz-percent").first()).toHaveText("50%");
});

test("narrow poll cards keep labels and percentages readable with hoverable voter faces", async ({
  page,
}) => {
  await page.setViewportSize({ width: 350, height: 700 });
  await open(
    page,
    `::poll{#p columns=2 shuffle=false}
Which one?

- [ ] ![The page after the change](/after.png) After
- [ ] Before
::`,
    350,
  );
  await page.evaluate(() => {
    const keys = [...document.querySelectorAll<HTMLElement>(".cqz-option")].map(
      (option) => option.dataset.key!,
    );
    const voters = ["Ana", "Mia", "Noor", "Sam", "Leo"].map((name) => ({ name }));
    document.dispatchEvent(
      new CustomEvent("comark-quiz:state", {
        detail: {
          voting: { open: false },
          results: {
            p: {
              total: 10,
              counts: Object.fromEntries(keys.map((key) => [key, voters.length])),
              voters: Object.fromEntries(keys.map((key) => [key, voters])),
            },
          },
        },
      }),
    );
  });

  for (const [index, name] of ["After", "Before"].entries()) {
    const card = cards(page).nth(index);
    await expect(card.locator(".cqz-label")).toHaveText(name);
    await expect(card.locator(".cqz-percent")).toHaveText("50%");
    await expect(card.locator(".cqz-voter")).toHaveText(["A", "M", "N", "+2"]);
    const textFits = await card.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return [...element.querySelectorAll(".cqz-label,.cqz-percent")].every((part) => {
        const range = document.createRange();
        range.selectNodeContents(part);
        const rects = [...range.getClientRects()];
        return (
          rects.length > 0 &&
          rects.every((rect) => rect.left >= bounds.left && rect.right <= bounds.right)
        );
      });
    });
    expect(textFits, `${name}: label and percent fit inside the card`).toBe(true);
    for (const voter of ["Ana", "Mia", "Noor"]) {
      await card.getByTitle(voter, { exact: true }).hover();
    }
  }
});

test("dark mode keeps the picked card and the focus ring visible", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await open(page, album("{#cards columns=2 shuffle=false}"), 700);
  await tap(cards(page).first().locator(".cqz-picture"));
  await expect(cards(page).first()).toHaveAttribute("data-state", "selected");
  expect(
    await cards(page)
      .first()
      .evaluate((element) => getComputedStyle(element).boxShadow),
  ).not.toBe("none");
});
