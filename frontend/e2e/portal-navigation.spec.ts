import { expect, test } from "@playwright/test";
import { fixture, signInApplicant } from "./fixture";

// Workspace shell (HM-033 phase 3): URL sections and the small-screen drawer.
test("portal sections have their own URLs, survive a reload and follow Back", async ({ page }) => {
  await signInApplicant(page, fixture());
  await page.goto("/portal?section=documents");
  await expect(page.getByRole("heading", { level: 1, name: "Documents" })).toBeVisible();

  const nav = page.getByRole("navigation", { name: /client portal navigation/i });
  await nav.getByRole("link", { name: /^Appointments/ }).click();
  await expect(page).toHaveURL(/section=appointments/);
  await expect(page.getByRole("heading", { level: 1, name: "Appointments" })).toBeFocused();

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Appointments" })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Documents" })).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the menu opens as a drawer, keeps focus inside, and closes with Escape", async ({ page }) => {
    await signInApplicant(page, fixture());
    const menu = page.getByRole("button", { name: "Open menu" });
    await menu.click();
    const drawer = page.getByRole("dialog", { name: /client portal menu/i });
    await expect(drawer).toBeVisible();
    // The page behind is inert while the drawer is open: Tab never reaches it. (A native
    // modal dialog may let focus move on to the browser's own toolbar, which is expected.)
    for (let i = 0; i < 15; i++) {
      await page.keyboard.press("Tab");
      const onPageBehind = await drawer.evaluate(
        (d) => document.activeElement !== document.body && !d.contains(document.activeElement)
      );
      expect(onPageBehind).toBe(false);
    }
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(menu).toBeFocused();

    await menu.click();
    await page.getByRole("dialog").getByRole("link", { name: /^Messages/ }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(page.getByRole("heading", { level: 1, name: "Messages" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
