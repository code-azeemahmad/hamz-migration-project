import { expect, test } from "@playwright/test";
import { fixture } from "./fixture";

test.describe("Public contact form", () => {
  test("submits a synthetic enquiry and blocks an immediate duplicate", async ({ page }) => {
    const f = fixture();
    const email = `e2e.contact.${f.uid}@example.com`;

    const fill = async () => {
      await page.getByLabel(/Full Name/i).fill(`E2E Contact ${f.uid}`);
      await page.getByLabel(/Email Address/i).fill(email);
      await page.getByLabel(/Enquiry Category/i).selectOption("General Migration Question");
      await page
        .getByLabel(/Enquiry Message/i)
        .fill("Synthetic end-to-end enquiry about skilled migration options.");
      await page.getByRole("checkbox").check();
    };

    await page.goto("/contact");
    await expect(page.locator('input[type="file"]')).toHaveCount(0);

    // Client-side validation blocks an empty submission.
    await page.getByRole("button", { name: "Send enquiry" }).click();
    await expect(page.getByRole("alert").first()).toBeVisible();

    await fill();
    await page.getByRole("button", { name: "Send enquiry" }).click();
    await expect(page.getByRole("heading", { name: /Enquiry received \(ENQ-[0-9A-F]{8}\)/ })).toBeVisible();

    // Same email + category within 10 minutes: the backend answers 409.
    await page.getByRole("button", { name: "Send another enquiry" }).click();
    await fill();
    await page.getByRole("button", { name: "Send enquiry" }).click();
    await expect(page.getByText(/already received a very similar enquiry/i)).toBeVisible();
  });

  test("the BFF refuses cross-site submissions", async ({ request }) => {
    const res = await request.post("/api/public/enquiries", {
      headers: { Origin: "https://attacker.example", "Content-Type": "application/json" },
      data: {
        full_name: "Cross Site",
        email: "cross.site@example.com",
        category: "General Migration Question",
        message: "This must never reach the backend.",
        consent_accepted: true,
      },
    });
    expect(res.status()).toBe(403);
  });
});

test.describe("Smart Assessment", () => {
  test("submits guided answers for human review", async ({ page }) => {
    const f = fixture();
    await page.goto("/smart-assessment");
    await expect(page.locator('input[type="file"]')).toHaveCount(0);

    await page.getByRole("button", { name: /Skilled Migration/i }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: /Outside Australia/i }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel(/General Occupation/i).fill("Civil engineering");
    await page.getByLabel(/Skilled Work Experience/i).selectOption("5_plus");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel(/Full Name/i).fill(`E2E Assessment ${f.uid}`);
    await page.getByLabel(/Email Address/i).fill(`e2e.assess.${f.uid}@example.com`);
    await page.getByRole("button", { name: "Continue" }).click();

    // Both acknowledgements are required.
    await page.getByRole("button", { name: /Submit assessment/i }).click();
    await expect(page.getByRole("alert").first()).toBeVisible();
    const boxes = page.getByRole("checkbox");
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    await page.getByRole("button", { name: /Submit assessment/i }).click();

    await expect(page.getByRole("heading", { name: /Assessment submitted \(ENQ-[0-9A-F]{8}\)/ })).toBeVisible();
    await expect(page.getByText(/No automated visa eligibility/i)).toBeVisible();
  });
});
