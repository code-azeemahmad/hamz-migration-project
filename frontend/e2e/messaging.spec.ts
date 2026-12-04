import { expect, test } from "@playwright/test";
import { fixture, signInApplicant, signInConsultant } from "./fixture";

/**
 * One conversation, end to end, across two real browser sessions:
 * applicant writes -> consultant (TOTP MFA) reads, adds an internal note, replies ->
 * applicant sees the reply but never the internal note.
 */
test.describe.configure({ mode: "serial" });

test("applicant sends a message from the portal", async ({ page }) => {
  const f = fixture();
  await signInApplicant(page, f);

  await page.getByRole("link", { name: /^Messages/ }).click();
  await expect(page.getByRole("heading", { name: new RegExp(f.case.reference) })).toBeVisible();
  await expect(page.getByText("No messages yet.")).toBeVisible();

  const body = `Hello from the applicant (${f.uid}). When is my next step?`;
  await page.getByLabel("Write a message").fill(body);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("list", { name: "Messages" }).getByText(body)).toBeVisible();
});

test("consultant reads, keeps an internal note private, and replies", async ({ page }) => {
  const f = fixture();
  await signInConsultant(page, f);

  const nav = page.getByRole("navigation", { name: /staff workspace navigation/i });
  await nav.getByRole("link", { name: /^Messages/ }).click();
  const thread = page.getByRole("button", { name: new RegExp(f.applicant.full_name) });
  await expect(thread).toContainText("1 unread");
  await thread.click();

  await expect(page.getByRole("heading", { name: new RegExp(f.case.title) })).toBeVisible();
  await expect(page.getByText(`Hello from the applicant (${f.uid}). When is my next step?`)).toBeVisible();
  await expect(page.getByText(/Visible to the client\. Use internal notes/)).toBeVisible();

  // Internal note: staff-only.
  await page.getByLabel("New internal note").fill(`E2E INTERNAL ONLY ${f.uid}: check employment gap.`);
  await page.getByRole("button", { name: /add note/i }).click();
  await expect(page.getByText(`E2E INTERNAL ONLY ${f.uid}: check employment gap.`)).toBeVisible();

  // Reply to the client.
  await page.getByLabel("Write a message").fill(`Reply from consultant (${f.uid}): please upload your skills assessment.`);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(
    page.getByRole("list", { name: "Messages" }).getByText(`Reply from consultant (${f.uid})`, { exact: false })
  ).toBeVisible();
});

test("applicant sees the reply but never the internal note", async ({ page }) => {
  const f = fixture();
  await signInApplicant(page, f);

  const todo = page.getByRole("region", { name: "What we need from you" });
  await expect(todo.getByText(/1 unread message from your agent/)).toBeVisible();
  await todo.getByRole("button", { name: "Read" }).click();
  await expect(page.getByText(`Reply from consultant (${f.uid})`, { exact: false })).toBeVisible();
  await expect(page.getByText(/INTERNAL ONLY/)).toHaveCount(0);

  for (const tab of [/^My cases/, /^Documents/, /^Notifications/]) {
    await page.getByRole("navigation", { name: /client portal navigation/i }).getByRole("link", { name: tab }).click();
    await expect(page.getByText(/INTERNAL ONLY/)).toHaveCount(0);
  }
});

test("applicant is refused by the staff workspace and staff APIs", async ({ page }) => {
  const f = fixture();
  await signInApplicant(page, f);

  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: /access denied/i })).toBeVisible();

  const api = await page.request.get(`/api/admin/cases/${f.case.id}/messages`);
  expect(api.status()).toBe(403);
  const notes = await page.request.get(`/api/admin/cases/${f.case.id}/notes`);
  expect(notes.status()).toBe(403);
  const bogus = await page.request.get("/api/applicant/cases/not-a-uuid/messages");
  expect(bogus.status()).toBe(400);
});
