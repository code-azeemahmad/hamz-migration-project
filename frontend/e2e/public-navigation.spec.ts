import { expect, test } from "@playwright/test";

// Phone-sized checks for the public site's keyboard and menu behaviour (HM-033 phase 2).
test.describe("public navigation on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("skip link is the first stop and jumps to the main content", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to main content" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page.locator("main#main")).toBeFocused();
  });

  test("menu opens, closes with Escape and returns focus to its button", async ({ page }) => {
    await page.goto("/");
    const toggle = page.getByRole("button", { name: "Open navigation menu" });
    await expect(page.locator("#site-menu")).toBeHidden();
    await toggle.click();
    const menu = page.locator("#site-menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("link", { name: "Book a consultation" })).toBeVisible();
    await expect(menu.getByRole("link", { name: "Sign in" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(page.getByRole("button", { name: "Open navigation menu" })).toBeFocused();
  });

  test("choosing a menu link goes there and closes the menu", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open navigation menu" }).click();
    await page.locator("#site-menu").getByRole("link", { name: "ART & appeals" }).click();
    await expect(page).toHaveURL(/\/art-appeals$/);
    await expect(page.getByRole("heading", { level: 1, name: "ART and appeals" })).toBeVisible();
    await expect(page.locator("#site-menu")).toBeHidden();
  });

  test("no page scrolls sideways", async ({ page }) => {
    for (const path of ["/", "/services", "/book-consultation", "/contact", "/smart-assessment", "/privacy"]) {
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
});
