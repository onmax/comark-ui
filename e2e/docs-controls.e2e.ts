import { expect, test } from "@playwright/test";

test("the installer keeps a selectable command when clipboard access fails", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined });
    document.execCommand = () => false;
  });
  await page.goto("/");
  const copy = page.getByRole("button", { name: "Copy the install command" });
  await page.getByRole("tab", { name: "npm", exact: true }).click();
  await expect(copy).toContainText("npm install");
  await copy.click();
  const fallback = page.getByText("Copy failed. Select the command below");
  await expect(fallback).toContainText("npm install");
  await page.getByRole("tab", { name: "For agents" }).click();
  await expect(fallback).toHaveCount(0);
  await expect(copy).toContainText("vp dlx skills add");
  await page.getByRole("tab", { name: "For humans" }).click();
  await expect(copy).toContainText("npm install");
});
