import { describe, it, expect, beforeAll } from "vitest";
import crypto from "node:crypto";
import { execSync } from "node:child_process";

// Route handlers under test
import { GET as getApplicantEnquiriesHandler, POST as postApplicantEnquiriesHandler } from "@/app/api/applicant/enquiries/route";
import { GET as getApplicantCasesHandler } from "@/app/api/applicant/cases/route";
import { GET as getApplicantCaseDetailHandler } from "@/app/api/applicant/cases/[id]/route";
import { GET as getAdminEnquiriesHandler } from "@/app/api/admin/enquiries/route";
import { PATCH as patchAdminEnquiryStatusHandler } from "@/app/api/admin/enquiries/[id]/status/route";
import { POST as postAdminEnquiryConvertHandler } from "@/app/api/admin/enquiries/[id]/convert/route";
import { GET as getAdminCasesHandler, POST as postAdminCasesHandler } from "@/app/api/admin/cases/route";
import { GET as getAdminCaseDetailHandler } from "@/app/api/admin/cases/[id]/route";
import { PATCH as patchAdminCaseStatusHandler } from "@/app/api/admin/cases/[id]/status/route";
import { POST as postAdminCaseAssignHandler } from "@/app/api/admin/cases/[id]/assign/route";
import { GET as getAdminCaseNotesHandler, POST as postAdminCaseNotesHandler } from "@/app/api/admin/cases/[id]/notes/route";
import { GET as getAdminCaseTasksHandler, POST as postAdminCaseTasksHandler } from "@/app/api/admin/cases/[id]/tasks/route";
import { PATCH as patchAdminTaskHandler } from "@/app/api/admin/tasks/[id]/route";

import { POST as loginHandler } from "@/app/api/auth/login/route";
import { POST as mfaVerifyHandler } from "@/app/api/auth/mfa/verify/route";

function base32Decode(base32: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (let i = 0; i < base32.length; i++) {
    const val = alphabet.indexOf(base32[i].toUpperCase());
    if (val === -1) continue;
    bits += val.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.substring(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

function computeTotp(secret: string, timeStep = 30): string {
  const key = base32Decode(secret);
  const epoch = Math.floor(Date.now() / 1000);
  const counter = Math.floor(epoch / timeStep);
  const buf = Buffer.alloc(8);
  buf.writeBigInt64BE(BigInt(counter));
  const hmac = crypto.createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return (code % 1000000).toString().padStart(6, "0");
}

function extractCookie(res: Response): string {
  if (typeof res.headers.getSetCookie === "function") {
    const cookies = res.headers.getSetCookie();
    if (cookies.length > 0) return cookies[0].split(";")[0];
  }
  const raw = res.headers.get("set-cookie");
  if (!raw) return "";
  return raw.split(";")[0];
}

describe("WP10 Next.js BFF Intake & Case Management Integration", () => {
  const testRunId = crypto.randomBytes(4).toString("hex");
  const applicantEmail = `app.wp10.${testRunId}@example.com`;
  const applicantPw = "Applicant!Passw0rd#2026";
  let applicantCookie = "";
  let applicantCsrf = "";

  const adminEmail = `admin.wp10.${testRunId}@example.com`;
  const adminPw = "Admin!Passw0rd#2026";
  const mfaSecret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
  let adminCookie = "";
  let adminCsrf = "";

  let createdEnquiryId = "";
  let createdCaseId = "";
  let createdCaseRef = "";
  let createdNoteId = "";
  let createdTaskId = "";

  beforeAll(async () => {
    // 1. Provision pre-verified Applicant and Admin in DB
    execSync(
      `cd ../backend && .venv/bin/python -c "
from app.db.session import engine
from sqlalchemy.orm import Session
from sqlalchemy import select
from app.models.identity import User, Role, UserRole, UserMfaMethod
from app.models.intake import Applicant
from app.models.enums import UserStatus, MfaType, ApplicantStatus
from app.security.passwords import hash_password
from app.security.encryption import LocalFernetEncryptor

fernet = LocalFernetEncryptor()

with Session(engine) as db:
    # 1. Applicant
    app_u = User(
        email='${applicantEmail}',
        email_normalized='${applicantEmail}',
        password_hash=hash_password('${applicantPw}'),
        full_name='WP10 BFF Applicant',
        status=UserStatus.ACTIVE,
    )
    db.add(app_u)
    db.flush()
    r_app = db.scalar(select(Role).where(Role.code == 'applicant'))
    if r_app:
        db.add(UserRole(user_id=app_u.id, role_id=r_app.id))
    applicant = Applicant(
        user_id=app_u.id,
        full_name='WP10 BFF Applicant',
        email_normalized='${applicantEmail}',
        status=ApplicantStatus.ACTIVE,
    )
    db.add(applicant)

    # 2. Admin (super_admin with MFA enabled)
    admin_u = User(
        email='${adminEmail}',
        email_normalized='${adminEmail}',
        password_hash=hash_password('${adminPw}'),
        full_name='WP10 BFF Admin',
        status=UserStatus.ACTIVE,
        mfa_enabled=True,
    )
    db.add(admin_u)
    db.flush()
    r_admin = db.scalar(select(Role).where(Role.code == 'super_admin'))
    if r_admin:
        db.add(UserRole(user_id=admin_u.id, role_id=r_admin.id))
    db.add(UserMfaMethod(
        user_id=admin_u.id,
        method_type=MfaType.TOTP,
        secret_ciphertext=fernet.encrypt('${mfaSecret}'),
        is_active=True,
    ))
    db.commit()
"`,
      { encoding: "utf-8" }
    );

    // 2. Sign in Applicant
    const appLoginReq = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ email: applicantEmail, password: applicantPw }),
    });
    const appLoginRes = await loginHandler(appLoginReq);
    expect(appLoginRes.status).toBe(200);
    applicantCookie = extractCookie(appLoginRes);
    const appLoginData = await appLoginRes.json();
    applicantCsrf = appLoginData.csrf_token;
    expect(applicantCookie).toContain("hamz_session=");

    // 3. Sign in Admin (Staff login requires MFA verification)
    const adminLoginReq = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ email: adminEmail, password: adminPw }),
    });
    const adminLoginRes = await loginHandler(adminLoginReq);
    expect(adminLoginRes.status).toBe(200);
    const pendingAdminCookie = extractCookie(adminLoginRes);
    const adminLoginData = await adminLoginRes.json();
    expect(adminLoginData.mfa_required).toBe(true);

    // Complete MFA challenge
    const totp = computeTotp(mfaSecret);
    const mfaReq = new Request("http://localhost:3000/api/auth/mfa/verify", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Cookie: pendingAdminCookie,
        "X-CSRF-Token": adminLoginData.csrf_token,
      },
      body: JSON.stringify({ code: totp }),
    });
    const mfaRes = await mfaVerifyHandler(mfaReq);
    expect(mfaRes.status).toBe(200);
    adminCookie = extractCookie(mfaRes);
    const mfaData = await mfaRes.json();
    adminCsrf = mfaData.csrf_token;
    expect(adminCookie).toContain("hamz_session=");
  });

  // =========================================================================
  // 1. Applicant Intake & Enquiry Endpoints
  // =========================================================================

  it("1.1 Applicant enquiry submission via BFF route handler enforces consent and CSRF", async () => {
    // Missing consent rejected (400)
    const noConsentReq = new Request("http://localhost:3000/api/applicant/enquiries", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Cookie: applicantCookie,
        "X-CSRF-Token": applicantCsrf,
      },
      body: JSON.stringify({
        full_name: "WP10 BFF Applicant",
        email: applicantEmail,
        category: "Work Visa",
        message: "Enquiring about Subclass 482 sponsorship requirements.",
        consent_accepted: false,
      }),
    });
    const noConsentRes = await postApplicantEnquiriesHandler(noConsentReq);
    expect(noConsentRes.status).toBe(400);

    // Valid submission (201)
    const validReq = new Request("http://localhost:3000/api/applicant/enquiries", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Cookie: applicantCookie,
        "X-CSRF-Token": applicantCsrf,
      },
      body: JSON.stringify({
        full_name: "WP10 BFF Applicant",
        email: applicantEmail,
        category: "Work Visa",
        message: "Enquiring about Subclass 482 sponsorship requirements.",
        consent_accepted: true,
      }),
    });
    const validRes = await postApplicantEnquiriesHandler(validReq);
    expect(validRes.status).toBe(201);
    const data = await validRes.json();
    expect(data.id).toBeDefined();
    expect(data.status).toBe("NEW");
    createdEnquiryId = data.id;

    // Rapid duplicate submission rejected (409)
    const dupReq = new Request("http://localhost:3000/api/applicant/enquiries", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Cookie: applicantCookie,
        "X-CSRF-Token": applicantCsrf,
      },
      body: JSON.stringify({
        full_name: "WP10 BFF Applicant",
        email: applicantEmail,
        category: "Work Visa",
        message: "Enquiring about Subclass 482 sponsorship requirements duplicate.",
        consent_accepted: true,
      }),
    });
    const dupRes = await postApplicantEnquiriesHandler(dupReq);
    expect(dupRes.status).toBe(409);
  });

  it("1.2 Applicant lists their own submitted enquiries", async () => {
    const req = new Request("http://localhost:3000/api/applicant/enquiries", {
      method: "GET",
      headers: {
        Cookie: applicantCookie,
      },
    });
    const res = await getApplicantEnquiriesHandler(req);
    expect(res.status).toBe(200);
    const list = (await res.json()) as { id: string }[];
    expect(Array.isArray(list)).toBe(true);
    expect(list.some((e) => e.id === createdEnquiryId)).toBe(true);
  });

  // =========================================================================
  // 2. Admin Enquiry Management & Conversion
  // =========================================================================

  it("2.1 Admin lists and searches enquiries via BFF route handler", async () => {
    const req = new Request(`http://localhost:3000/api/admin/enquiries?search=${applicantEmail}`, {
      method: "GET",
      headers: {
        Cookie: adminCookie,
      },
    });
    const res = await getAdminEnquiriesHandler(req);
    expect(res.status).toBe(200);
    const list = (await res.json()) as { id: string }[];
    expect(Array.isArray(list)).toBe(true);
    expect(list.some((e) => e.id === createdEnquiryId)).toBe(true);
  });

  it("2.2 Admin updates enquiry status to UNDER_REVIEW", async () => {
    const req = new Request(`http://localhost:3000/api/admin/enquiries/${createdEnquiryId}/status`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Cookie: adminCookie,
        "X-CSRF-Token": adminCsrf,
      },
      body: JSON.stringify({ status: "UNDER_REVIEW" }),
    });
    const res = await patchAdminEnquiryStatusHandler(req, {
      params: Promise.resolve({ id: createdEnquiryId }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe("UNDER_REVIEW");
  });

  it("2.3 Admin converts enquiry to a new Matter Case", async () => {
    const req = new Request(`http://localhost:3000/api/admin/enquiries/${createdEnquiryId}/convert`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Cookie: adminCookie,
        "X-CSRF-Token": adminCsrf,
      },
      body: JSON.stringify({
        visa_subclass_code: "482",
        title: "TSS Employer Sponsored Visa",
        initial_notes: "Initial phone consultation completed; employer sponsor ready.",
      }),
    });
    const res = await postAdminEnquiryConvertHandler(req, {
      params: Promise.resolve({ id: createdEnquiryId }),
    });
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.id).toBeDefined();
    expect(data.case_reference).toMatch(/^HM-2026-\d{4}$/);
    expect(data.internal_status).toBe("ENQUIRY_RECEIVED");
    expect(data.client_visible_status).toBe("RECEIVED");
    createdCaseId = data.id;
    createdCaseRef = data.case_reference;
  });

  // =========================================================================
  // 3. Cases Management & Strict Data Isolation
  // =========================================================================

  it("3.1 Applicant retrieves case list and details: receives ONLY client-visible data", async () => {
    // List applicant cases
    const listReq = new Request("http://localhost:3000/api/applicant/cases", {
      method: "GET",
      headers: { Cookie: applicantCookie },
    });
    const listRes = await getApplicantCasesHandler(listReq);
    expect(listRes.status).toBe(200);
    const cases = (await listRes.json()) as { id: string }[];
    expect(cases.some((c) => c.id === createdCaseId)).toBe(true);

    // Get case detail
    const detailReq = new Request(`http://localhost:3000/api/applicant/cases/${createdCaseId}`, {
      method: "GET",
      headers: { Cookie: applicantCookie },
    });
    const detailRes = await getApplicantCaseDetailHandler(detailReq, {
      params: Promise.resolve({ id: createdCaseId }),
    });
    expect(detailRes.status).toBe(200);
    const clientCase = await detailRes.json();

    // Verify client view
    expect(clientCase.id).toBe(createdCaseId);
    expect(clientCase.case_reference).toBe(createdCaseRef);
    expect(clientCase.client_visible_status).toBe("RECEIVED");

    // CONFIDENTIALITY ASSERTIONS: internal status & notes MUST NEVER LEAK to applicant
    expect(clientCase.internal_status).toBeUndefined();
    expect(clientCase.notes).toBeUndefined();
    expect(clientCase.internal_notes).toBeUndefined();
  });

  it("3.2 Admin retrieves internal case details: includes internal status and events", async () => {
    const req = new Request(`http://localhost:3000/api/admin/cases/${createdCaseId}`, {
      method: "GET",
      headers: { Cookie: adminCookie },
    });
    const res = await getAdminCaseDetailHandler(req, {
      params: Promise.resolve({ id: createdCaseId }),
    });
    expect(res.status).toBe(200);
    const adminCase = await res.json();
    expect(adminCase.internal_status).toBe("ENQUIRY_RECEIVED");
    expect(adminCase.client_visible_status).toBe("RECEIVED");
    expect(adminCase.events.length).toBeGreaterThanOrEqual(1);
  });

  it("3.3 Admin updates case status with client visibility flag", async () => {
    const req = new Request(`http://localhost:3000/api/admin/cases/${createdCaseId}/status`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Cookie: adminCookie,
        "X-CSRF-Token": adminCsrf,
      },
      body: JSON.stringify({
        internal_status: "ACTIVE_CLIENT",
        client_visible_status: "IN_REVIEW",
        summary: "Documentation lodged with department. Matter is actively in review.",
        is_client_visible: true,
      }),
    });
    const res = await patchAdminCaseStatusHandler(req, {
      params: Promise.resolve({ id: createdCaseId }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.internal_status).toBe("ACTIVE_CLIENT");
    expect(data.client_visible_status).toBe("IN_REVIEW");

    // Verify applicant now sees updated client status
    const appDetailReq = new Request(`http://localhost:3000/api/applicant/cases/${createdCaseId}`, {
      method: "GET",
      headers: { Cookie: applicantCookie },
    });
    const appRes = await getApplicantCaseDetailHandler(appDetailReq, {
      params: Promise.resolve({ id: createdCaseId }),
    });
    expect(appRes.status).toBe(200);
    expect((await appRes.json()).client_visible_status).toBe("IN_REVIEW");
  });

  // =========================================================================
  // 4. Confidential Internal Notes & Tasks
  // =========================================================================

  it("4.1 Admin creates confidential internal note on case", async () => {
    const req = new Request(`http://localhost:3000/api/admin/cases/${createdCaseId}/notes`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Cookie: adminCookie,
        "X-CSRF-Token": adminCsrf,
      },
      body: JSON.stringify({
        body: "Confidential MARA note: employer turnover documents verified clean.",
        is_pinned: true,
      }),
    });
    const res = await postAdminCaseNotesHandler(req, {
      params: Promise.resolve({ id: createdCaseId }),
    });
    expect(res.status).toBe(201);
    const note = await res.json();
    expect(note.id).toBeDefined();
    expect(note.body).toContain("Confidential MARA note");
    expect(note.is_pinned).toBe(true);
    createdNoteId = note.id;
  });

  it("4.2 Admin retrieves internal notes list for case", async () => {
    const req = new Request(`http://localhost:3000/api/admin/cases/${createdCaseId}/notes`, {
      method: "GET",
      headers: { Cookie: adminCookie },
    });
    const res = await getAdminCaseNotesHandler(req, {
      params: Promise.resolve({ id: createdCaseId }),
    });
    expect(res.status).toBe(200);
    const notes = (await res.json()) as { id: string }[];
    expect(Array.isArray(notes)).toBe(true);
    expect(notes.some((n) => n.id === createdNoteId)).toBe(true);
  });

  it("4.3 Admin creates and updates case task", async () => {
    // Create task
    const createReq = new Request(`http://localhost:3000/api/admin/cases/${createdCaseId}/tasks`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Cookie: adminCookie,
        "X-CSRF-Token": adminCsrf,
      },
      body: JSON.stringify({
        title: "Request Nominee Evidence",
        description: "Obtain payroll documentation from nominating sponsor.",
        priority: "HIGH",
      }),
    });
    const createRes = await postAdminCaseTasksHandler(createReq, {
      params: Promise.resolve({ id: createdCaseId }),
    });
    expect(createRes.status).toBe(201);
    const task = await createRes.json();
    expect(task.id).toBeDefined();
    expect(task.status).toBe("OPEN");
    createdTaskId = task.id;

    // Update task to DONE
    const patchReq = new Request(`http://localhost:3000/api/admin/tasks/${createdTaskId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Cookie: adminCookie,
        "X-CSRF-Token": adminCsrf,
      },
      body: JSON.stringify({ status: "DONE" }),
    });
    const patchRes = await patchAdminTaskHandler(patchReq, {
      params: Promise.resolve({ id: createdTaskId }),
    });
    expect(patchRes.status).toBe(200);
    const updated = (await patchRes.json()) as { status: string };
    expect(updated.status).toBe("DONE");
    // 4.4 Admin lists tasks for case via getAdminCaseTasksHandler
    const listTasksReq = new Request(`http://localhost:3000/api/admin/cases/${createdCaseId}/tasks`, {
      method: "GET",
      headers: { Cookie: adminCookie },
    });
    const listTasksRes = await getAdminCaseTasksHandler(listTasksReq, {
      params: Promise.resolve({ id: createdCaseId }),
    });
    expect(listTasksRes.status).toBe(200);
    const tasks = (await listTasksRes.json()) as { id: string }[];
    expect(tasks.some((t) => t.id === createdTaskId)).toBe(true);

    // 4.5 Admin lists and assigns cases via route handlers
    const listCasesReq = new Request("http://localhost:3000/api/admin/cases", {
      method: "GET",
      headers: { Cookie: adminCookie },
    });
    const listCasesRes = await getAdminCasesHandler(listCasesReq);
    expect(listCasesRes.status).toBe(200);

    const assignReq = new Request(`http://localhost:3000/api/admin/cases/${createdCaseId}/assign`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Cookie: adminCookie,
        "X-CSRF-Token": adminCsrf,
      },
      body: JSON.stringify({ consultant_id: null }),
    });
    const assignRes = await postAdminCaseAssignHandler(assignReq, {
      params: Promise.resolve({ id: createdCaseId }),
    });
    expect(assignRes.status).toBe(200);

    // 4.6 Direct case creation via postAdminCasesHandler
    const directCaseReq = new Request("http://localhost:3000/api/admin/cases", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Cookie: adminCookie,
        "X-CSRF-Token": adminCsrf,
      },
      body: JSON.stringify({
        applicant_id: "00000000-0000-0000-0000-000000000000",
        visa_subclass_code: "189",
        title: "Direct Case Attempt",
      }),
    });
    const directRes = await postAdminCasesHandler(directCaseReq);
    // Non-existent applicant returns 404
    expect(directRes.status).toBe(404);
  });
});
