import { expect, test, type Page } from "@playwright/test";
import { fixture, signIn } from "./fixture";

/**
 * Booking a consultation, end to end against the real backend (hamz_test):
 *  1. inside the portal: Appointments -> Book a consultation -> pick a time -> confirm;
 *  2. from the public booking page: pick a time -> sign in -> the portal opens with that
 *     time already chosen -> confirm.
 * The seed gives the E2E consultant opening hours every day, 07:00-22:00 Melbourne.
 */
test.describe.configure({ mode: "serial" });

async function openAppointments(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^Appointments/ }).click();
  await expect(page.getByRole("heading", { name: "Appointments" })).toBeVisible();
}

/** Walks the day list until a time with the given consultant appears, and picks it. */
async function pickTimeWith(page: Page, consultantName: string): Promise<string> {
  const daySelect = page.getByLabel("Day");
  await expect(daySelect).toBeVisible();
  const days = await daySelect.locator("option").evaluateAll((opts) =>
    opts.map((o) => (o as HTMLOptionElement).value)
  );
  for (const day of days) {
    await daySelect.selectOption(day);
    const times = page.getByRole("radio", { name: new RegExp(consultantName) });
    if ((await times.count()) > 0) {
      const time = times.first();
      const label = (await time.locator("xpath=..").innerText()).trim();
      await time.check();
      return label;
    }
  }
  throw new Error(`No time offered with ${consultantName}`);
}

test("applicant books a consultation inside the portal", async ({ page }) => {
  const f = fixture();
  await signIn(page, f.applicant.email, f.applicant.password);
  await expect(page).toHaveURL(/\/portal\/dashboard/);
  await openAppointments(page);

  await page.getByRole("button", { name: "Book a consultation" }).click();
  await page.getByLabel("Show times in").selectOption("Asia/Karachi");
  const picked = await pickTimeWith(page, f.consultant.full_name);
  await page.getByRole("radio", { name: "Phone" }).check();
  await page.getByLabel(/Related case/).selectOption({ label: `${f.case.reference} · ${f.case.title}` });
  await page.getByLabel(/Anything we should know/).fill(`E2E booking ${f.uid}`);

  const confirm = page.getByRole("button", { name: "Confirm booking" });
  await expect(confirm).toBeEnabled();
  await confirm.click();

  await expect(page.getByText(/^Booked: /)).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm booking" })).toHaveCount(0);
  const upcoming = page.locator("div.rounded-lg", { hasText: `with ${f.consultant.full_name}` });
  await expect(upcoming.first()).toContainText("Phone");
  expect(picked).toContain(f.consultant.full_name);
});

test("a time chosen on the public page carries through sign-in into the portal", async ({ page }) => {
  const f = fixture();
  await page.goto("/book-consultation");

  // Each change of type, timezone or date runs a live slot search; wait for it, so the
  // page's placeholder times are never mistaken for real ones.
  const slotSearch = () =>
    page.waitForResponse((r) => r.url().includes("/api/public/booking/slots") && r.ok());

  // Step 1: consultation (first live type is preselected) and meeting format.
  await page.getByRole("button", { name: /Online Video/ }).click();
  await Promise.all([slotSearch(), page.getByRole("button", { name: "Continue to Date & Time" }).click()]);

  // Step 2: Pakistan time, then the first date that has free times (first time is preselected).
  await Promise.all([slotSearch(), page.getByRole("button", { name: "Pakistan (PKT)" }).click()]);
  const continueToDetails = page.getByRole("button", { name: "Continue to Details" });
  const dates = page.locator("button[aria-pressed]", { hasText: /^[A-Z][a-z]{2}, \d{1,2} [A-Z][a-z]{2}$/ });
  const slotButtons = page.locator("button[aria-pressed]", { hasText: /PKT|Melb \(/ });
  const dateCount = await dates.count();
  let found = (await slotButtons.count()) > 0; // the first date is already selected
  for (let i = 1; i < dateCount && !found; i++) {
    await Promise.all([slotSearch(), dates.nth(i).click()]);
    found = (await slotButtons.count()) > 0;
  }
  expect(found, "a date with free times").toBe(true);
  await expect(continueToDetails).toBeEnabled();
  const chosen = slotButtons.and(page.locator('[aria-pressed="true"]'));
  const chosenPkt = (await chosen.locator("div").first().innerText()).replace(/\s*PKT$/, "").trim();
  await continueToDetails.click();

  // Step 3 and 4: details, then the preview; nothing is booked yet.
  await page.getByLabel("Full Name *").fill(f.applicant.full_name);
  await page.getByLabel("Email Address *").fill(f.applicant.email);
  await page.getByRole("button", { name: "Review Summary" }).click();
  await page.getByRole("button", { name: "Confirm Preview Slot" }).click();

  const signInLink = page.getByRole("link", { name: /Sign In to Complete Booking/ });
  const href = (await signInLink.getAttribute("href")) ?? "";
  expect(href).toMatch(/^\/login\?redirect=%2Fportal%3Fbook%3D1%26type%3D[0-9a-f-]{36}/);
  // Only catalogue ids, the time and display choices travel in the link.
  expect(decodeURIComponent(href)).not.toContain(f.applicant.email);
  expect(decodeURIComponent(href)).not.toContain(encodeURIComponent(f.applicant.email));
  await signInLink.click();

  await page.getByLabel("Email Address").fill(f.applicant.email);
  await page.getByLabel("Password", { exact: true }).fill(f.applicant.password);
  await page.getByRole("button", { name: "Sign In" }).click();

  // The portal opens on Appointments with the chosen time kept, and the URL cleaned.
  await expect(page.getByText(/We kept the time you chose on our website/)).toBeVisible();
  await expect(page).toHaveURL(/\/portal$/);
  await expect(page.getByLabel("Show times in")).toHaveValue("Asia/Karachi");
  await expect(page.getByRole("radio", { name: "Online video" })).toBeChecked();
  await expect(page.locator(`input[type=radio][value*="|"]:checked`)).toHaveCount(1);
  // Same time as chosen on the public page ("09:00 am" there, "9:00 am" here).
  const [hm, ampm] = chosenPkt.replace(/^0/, "").split(/\s+/);
  await expect(page.locator("label", { has: page.locator(`input[value*="|"]:checked`) })).toContainText(
    new RegExp(`^${hm}\\s*${ampm}`, "i")
  );

  await page.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page.getByText(/^Booked: /)).toBeVisible();
  await expect(page.getByText(/Online video/).first()).toBeVisible();
});
