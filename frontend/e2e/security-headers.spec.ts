import { expect, test, type Page } from "@playwright/test";
import { fixture, signInApplicant, signInConsultant } from "./fixture";

/*
 * Phase 7 (HM-036): every page is served with a nonce-based Content-Security-Policy and the
 * static security headers, and real pages hydrate and run without a single CSP violation.
 */
async function trackViolations(page: Page): Promise<string[]> {
  const violations: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" && /Content Security Policy/i.test(msg.text())) {
      violations.push(msg.text());
    }
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      console.error(`Content Security Policy violation: ${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  return violations;
}

test("pages carry CSP and hardening headers", async ({ request }) => {
  for (const path of ["/", "/contact", "/login"]) {
    const res = await request.get(path);
    expect(res.status()).toBe(200);
    const h = res.headers();
    expect(h["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["cross-origin-opener-policy"]).toBe("same-origin");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["x-powered-by"]).toBeUndefined();
  }
  const a = (await request.get("/")).headers()["content-security-policy"];
  const b = (await request.get("/")).headers()["content-security-policy"];
  expect(a).not.toEqual(b);
});

test("public pages hydrate and work without CSP violations", async ({ page }) => {
  const violations = await trackViolations(page);
  for (const path of ["/", "/about", "/contact", "/smart-assessment", "/book-consultation", "/login"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  // Client-side interaction proves the nonce'd scripts executed.
  await page.goto("/contact");
  await page.locator('form button[type="submit"]').first().click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  expect(violations).toEqual([]);
});

test("portal and staff workspace run without CSP violations", async ({ page, context }) => {
  const violations = await trackViolations(page);
  const f = fixture();
  await signInApplicant(page, f);
  await page.goto("/portal?section=documents");
  await expect(page.locator("main h1").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  await context.clearCookies();

  await signInConsultant(page, f);
  await page.goto(`/admin?section=cases&case=${f.case.id}`);
  await expect(page.locator("main h1").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(violations).toEqual([]);
});
