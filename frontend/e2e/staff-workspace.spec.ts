import { expect, test } from "@playwright/test";
import { fixture, signInConsultant } from "./fixture";

// Staff lists (HM-033 phase 4): table, sorting, case links in the URL, phone layout.
test("cases open from a table link with their own URL, and Back returns to the list", async ({ page }) => {
  const f = fixture();
  await signInConsultant(page, f);
  await page.goto("/admin?section=cases");

  await page.getByLabel("Search reference, title or applicant").fill(f.case.reference);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const table = page.getByRole("table", { name: "Cases" });
  const link = table.getByRole("link", { name: f.case.reference });
  await expect(link).toHaveAttribute("href", `/admin?section=cases&case=${f.case.id}`);

  const header = table.getByRole("columnheader", { name: /^Updated/ });
  await header.getByRole("button").click();
  await expect(header).toHaveAttribute("aria-sort", "ascending");

  await link.click();
  await expect(page).toHaveURL(new RegExp(`case=${f.case.id}`));
  await expect(page.getByRole("heading", { level: 1, name: new RegExp(f.case.title) })).toBeFocused();

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: new RegExp(f.case.title) })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Cases" })).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("wide tables scroll inside their own region, not the page", async ({ page }) => {
    await signInConsultant(page, fixture());
    await page.goto("/admin?section=cases");
    const region = page.getByRole("region", { name: "Cases" });
    await expect(region).toBeVisible();

    const sizes = await region.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    expect(sizes.scroll).toBeGreaterThan(sizes.client);
    const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(pageOverflow).toBeLessThanOrEqual(0);

    // The region is focusable, so keyboard users can scroll it with the arrow keys.
    await region.focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  });
});
