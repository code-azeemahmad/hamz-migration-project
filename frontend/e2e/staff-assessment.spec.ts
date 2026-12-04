import { expect, test } from "@playwright/test";
import { fixture, signInConsultant } from "./fixture";

test("staff see Smart Assessment answers in the enquiry queue", async ({ page, request }) => {
  const f = fixture();
  const name = `E2E Queue Assessment ${f.uid}`;

  // Submit through the public BFF exactly as the browser form does.
  const res = await request.post("/api/public/assessments", {
    headers: { Origin: "http://localhost:3101", "Content-Type": "application/json" },
    data: {
      full_name: name,
      email: `e2e.queue.${f.uid}@example.com`,
      preferred_contact_method: "EMAIL",
      area_of_interest: "student",
      location_status: "in_australia",
      answers: { study_goal_level: "masters", has_offer_letter: "conditional" },
      eligibility_disclaimer_acknowledged: true,
      consent_accepted: true,
    },
  });
  expect(res.status()).toBe(201);

  await signInConsultant(page, f);
  const nav = page.getByRole("navigation", { name: /staff workspace navigation/i });
  await nav.getByRole("button", { name: /^Enquiries/ }).click();
  await page.getByRole("button", { name: new RegExp(name) }).click();

  const answers = page.getByRole("region", { name: "Smart Assessment answers" });
  await expect(answers).toBeVisible();
  await expect(answers).toContainText("Masters");
  await expect(answers).toContainText("Conditional");
  await expect(answers).toContainText(/not an eligibility outcome/i);
});
