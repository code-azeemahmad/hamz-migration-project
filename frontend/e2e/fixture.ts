import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { totp } from "./totp";

export interface E2EFixture {
  uid: string;
  consultant: { email: string; password: string; totp_secret: string; full_name: string };
  applicant: { email: string; password: string; full_name: string };
  case: { id: string; reference: string; title: string };
}

export function fixture(): E2EFixture {
  const raw = process.env.E2E_FIXTURE;
  if (!raw) throw new Error("E2E_FIXTURE missing: global setup did not run");
  return JSON.parse(raw) as E2EFixture;
}

export async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email Address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
}

export async function signInApplicant(page: Page, f: E2EFixture): Promise<void> {
  await signIn(page, f.applicant.email, f.applicant.password);
  await expect(page).toHaveURL(/\/portal\/dashboard/);
  await expect(page.getByRole("heading", { name: /welcome/i })).toBeVisible();
}

// The backend refuses a TOTP code from an already-used 30 s step (replay protection),
// so consecutive staff logins in one run wait for the next step. The last used step is
// kept in a per-run file, because Playwright may start a new worker (and so lose module
// state) between test files.
const stepFile = () => path.join(tmpdir(), `hamz-e2e-totp-${fixture().uid}`);
const currentStep = () => Math.floor(Date.now() / 30_000);

function readLastStep(): number {
  try {
    return Number(readFileSync(stepFile(), "utf8")) || -1;
  } catch {
    return -1;
  }
}

function recordStep(step: number) {
  writeFileSync(stepFile(), String(Math.max(step, readLastStep())));
}

async function freshTotp(secret: string): Promise<string> {
  const last = readLastStep();
  // Also avoid the last 3 s of a step: the server may check the code in the next step.
  while (currentStep() <= last || Date.now() % 30_000 > 27_000) {
    await new Promise((r) => setTimeout(r, 500));
  }
  recordStep(currentStep());
  return totp(secret);
}

export async function signInConsultant(page: Page, f: E2EFixture): Promise<void> {
  test.setTimeout(120_000);
  await signIn(page, f.consultant.email, f.consultant.password);
  await page.getByLabel("Verification or Recovery Code").fill(await freshTotp(f.consultant.totp_secret));
  await page.getByRole("button", { name: "Verify Identity" }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard/);
  // The backend marks the step in which it *checked* the code as used, which can be the
  // step after the one the code was made in. Record that later step, or the next sign-in
  // can reuse a burned step and be refused.
  recordStep(currentStep());
}
