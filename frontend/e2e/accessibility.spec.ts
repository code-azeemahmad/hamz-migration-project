import { expect, test, type Page } from "@playwright/test";
import { fixture, signInApplicant, signInConsultant } from "./fixture";

/*
 * Structural accessibility checks (HM-033 phase 5), run on every public page and every
 * portal and staff section. No extra dependency: the rules are checked in the page.
 *   - the document has a language and exactly one h1
 *   - heading levels never skip (h2 -> h4)
 *   - every image has alt text (empty alt = decorative)
 *   - every visible form control has a label
 *   - every visible link and button has an accessible name
 *   - ids are unique (labels and aria references depend on them)
 * Colour contrast is checked separately against the tokens (tests/design-tokens.test.ts).
 */
async function audit(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const visible = (el: Element) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      const s = getComputedStyle(el);
      return s.visibility !== "hidden" && s.display !== "none" && (r.width > 0 || r.height > 0);
    };
    const name = (el: Element): string => {
      const label = el.getAttribute("aria-label");
      if (label?.trim()) return label.trim();
      const by = el.getAttribute("aria-labelledby");
      if (by) return by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ").trim();
      const imgAlt = [...el.querySelectorAll("img[alt]")].map((i) => i.getAttribute("alt")).join(" ");
      return `${el.textContent ?? ""} ${imgAlt} ${el.getAttribute("title") ?? ""}`.trim();
    };

    if (!document.documentElement.lang) problems.push("html has no lang");
    const h1s = [...document.querySelectorAll("h1")].filter(visible);
    if (h1s.length !== 1) problems.push(`expected one h1, found ${h1s.length}`);

    let last = 0;
    for (const h of document.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
      if (!visible(h) && !h.closest("dialog[open]")) continue;
      const level = Number(h.tagName[1]);
      if (last && level > last + 1) problems.push(`heading jumps h${last} -> h${level}: "${h.textContent?.trim()}"`);
      last = level;
    }

    for (const img of document.querySelectorAll("img")) {
      if (!img.hasAttribute("alt")) problems.push(`img without alt: ${img.getAttribute("src")}`);
    }

    for (const c of document.querySelectorAll("input, select, textarea")) {
      const input = c as HTMLInputElement;
      if (input.type === "hidden" || !visible(c)) continue;
      const labelled =
        (input.labels && input.labels.length > 0) || c.getAttribute("aria-label") || c.getAttribute("aria-labelledby");
      if (!labelled) problems.push(`control without label: ${c.tagName.toLowerCase()}[name=${input.name}]`);
    }

    for (const el of document.querySelectorAll("a[href], button")) {
      if (!visible(el)) continue;
      if (!name(el)) problems.push(`${el.tagName.toLowerCase()} without a name: ${el.outerHTML.slice(0, 80)}`);
    }

    const seen = new Map<string, number>();
    for (const el of document.querySelectorAll("[id]")) seen.set(el.id, (seen.get(el.id) ?? 0) + 1);
    for (const [id, n] of seen) if (n > 1) problems.push(`duplicate id "${id}" (${n}x)`);

    return problems;
  });
}

const PUBLIC_PAGES = [
  "/",
  "/services",
  "/study-in-australia",
  "/art-appeals",
  "/about",
  "/contact",
  "/book-consultation",
  "/smart-assessment",
  "/privacy",
  "/terms",
  "/disclaimer",
  "/login",
  "/register",
  "/forgot-password",
];

test("public pages pass the structural accessibility checks", async ({ page }) => {
  const failures: string[] = [];
  for (const path of PUBLIC_PAGES) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    for (const p of await audit(page)) failures.push(`${path}: ${p}`);
  }
  expect(failures).toEqual([]);
});

const PORTAL_SECTIONS = ["", "cases", "documents", "appointments", "messages", "notifications", "account"];

test("every portal section passes the structural accessibility checks", async ({ page }) => {
  await signInApplicant(page, fixture());
  const failures: string[] = [];
  for (const section of PORTAL_SECTIONS) {
    await page.goto(section ? `/portal?section=${section}` : "/portal");
    await expect(page.locator("main h1").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    for (const p of await audit(page)) failures.push(`portal ${section || "overview"}: ${p}`);
  }
  expect(failures).toEqual([]);
});

const STAFF_SECTIONS = ["", "enquiries", "cases", "messages", "documents", "appointments"];

test("every staff section, and a case, pass the structural accessibility checks", async ({ page }) => {
  const f = fixture();
  await signInConsultant(page, f);
  const failures: string[] = [];
  const pages = [...STAFF_SECTIONS.map((s) => (s ? `/admin?section=${s}` : "/admin")), `/admin?section=cases&case=${f.case.id}`];
  for (const path of pages) {
    await page.goto(path);
    await expect(page.locator("main h1").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    for (const p of await audit(page)) failures.push(`${path}: ${p}`);
  }
  expect(failures).toEqual([]);
});
