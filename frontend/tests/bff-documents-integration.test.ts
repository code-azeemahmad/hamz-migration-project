/** @vitest-environment node */
import { describe, it, expect, beforeAll } from "vitest";
import crypto from "node:crypto";
import { execSync } from "node:child_process";
import { NextRequest } from "next/server";

// Route handlers under test
import {
  GET as getApplicantDocumentsHandler,
  POST as postApplicantDocumentUploadHandler,
} from "@/app/api/applicant/documents/route";
import { GET as getApplicantDocumentMetadataHandler } from "@/app/api/applicant/documents/[id]/route";
import { GET as getApplicantDocumentDownloadHandler } from "@/app/api/applicant/documents/[id]/download/route";
import { GET as getApplicantDocumentRequestsHandler } from "@/app/api/applicant/documents/requests/route";

import { GET as getAdminDocumentsHandler } from "@/app/api/admin/documents/route";
import { GET as getAdminDocumentDetailHandler } from "@/app/api/admin/documents/[id]/route";
import { GET as getAdminDocumentDownloadHandler } from "@/app/api/admin/documents/[id]/download/route";
import { POST as postAdminDocumentRequestsHandler } from "@/app/api/admin/documents/requests/route";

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

describe("WP11 Next.js BFF Document Management Integration", () => {
  const testRunId = crypto.randomBytes(4).toString("hex");
  const applicantEmail = `app.wp11.${testRunId}@example.com`;
  const applicantPw = "Applicant!Passw0rd#2026";
  let applicantCookie = "";
  let applicantCsrf = "";
  let applicantId = "";

  const adminEmail = `admin.wp11.${testRunId}@example.com`;
  const adminPw = "Admin!Passw0rd#2026";
  const mfaSecret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
  let adminCookie = "";
  let adminCsrf = "";

  let uploadedDocId = "";
  let createdRequestId = "";

  const validPdfBytes = Buffer.from(
    "%PDF-1.4\n1 0 obj\n<< /Title (Test Document) >>\nendobj\ntrailer\n<<>>\n%%EOF\n"
  );

  beforeAll(async () => {
    // 1. Provision pre-verified Applicant and Admin in DB
    const provisionResult = execSync(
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
        full_name='WP11 BFF Applicant',
        status=UserStatus.ACTIVE,
    )
    db.add(app_u)
    db.flush()
    r_app = db.scalar(select(Role).where(Role.code == 'applicant'))
    if r_app:
        db.add(UserRole(user_id=app_u.id, role_id=r_app.id))
    applicant = Applicant(
        user_id=app_u.id,
        full_name='WP11 BFF Applicant',
        email_normalized='${applicantEmail}',
        status=ApplicantStatus.ACTIVE,
    )
    db.add(applicant)
    db.flush()
    app_id = str(applicant.id)

    # 2. Admin (super_admin with MFA enabled)
    admin_u = User(
        email='${adminEmail}',
        email_normalized='${adminEmail}',
        password_hash=hash_password('${adminPw}'),
        full_name='WP11 BFF Admin',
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
    print(app_id)
"`,
      { encoding: "utf-8" }
    );

    applicantId = provisionResult.trim();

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

    // 3. Sign in Admin with MFA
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
  // 1. Applicant Document Upload Lifecycle via BFF
  // =========================================================================

  it("1.1 Upload rejected when CSRF token is missing", async () => {
    const formData = new FormData();
    const blob = new Blob([validPdfBytes], { type: "application/pdf" });
    formData.append("file", blob, "passport.pdf");
    formData.append("category", "IDENTITY");

    const req = new NextRequest("http://localhost:3000/api/applicant/documents", {
      method: "POST",
      headers: {
        Origin: "http://localhost:3000",
        Cookie: applicantCookie,
      },
      body: formData,
    });

    const res = await postApplicantDocumentUploadHandler(req);
    expect(res.status).toBe(403);
  });

  it("1.2 Upload succeeds with valid PDF, promoted through quarantine to AVAILABLE", async () => {
    const formData = new FormData();
    const blob = new Blob([validPdfBytes], { type: "application/pdf" });
    formData.append("file", blob, "my_passport.pdf");
    formData.append("category", "IDENTITY");

    const req = new NextRequest("http://localhost:3000/api/applicant/documents", {
      method: "POST",
      headers: {
        Origin: "http://localhost:3000",
        Cookie: applicantCookie,
        "X-CSRF-Token": applicantCsrf,
      },
      body: formData,
    });

    const res = await postApplicantDocumentUploadHandler(req);
    expect(res.status).toBe(201);
    const data = await res.json();

    expect(data.id).toBeDefined();
    uploadedDocId = data.id;
    expect(data.document_category).toBe("IDENTITY");
    expect(data.document_status).toBe("AVAILABLE");
    expect(data.scan_status).toBe("CLEAN");
    expect(data.original_filename).toBe("my_passport.pdf");
    expect(data.content_type).toBe("application/pdf");
  });

  // =========================================================================
  // 2. Applicant Document Listing & Metadata via BFF
  // =========================================================================

  it("2.1 Applicant lists their documents via BFF", async () => {
    const req = new NextRequest("http://localhost:3000/api/applicant/documents", {
      method: "GET",
      headers: {
        Cookie: applicantCookie,
      },
    });

    const res = await getApplicantDocumentsHandler(req);
    expect(res.status).toBe(200);
    const list = await res.json();
    expect(Array.isArray(list)).toBe(true);
    expect(list.length).toBeGreaterThanOrEqual(1);

    const doc = list.find((d: { id: string }) => d.id === uploadedDocId);
    expect(doc).toBeDefined();
    expect(doc.document_status).toBe("AVAILABLE");
  });

  it("2.2 Applicant retrieves specific document metadata via BFF", async () => {
    const req = new NextRequest(`http://localhost:3000/api/applicant/documents/${uploadedDocId}`, {
      method: "GET",
      headers: {
        Cookie: applicantCookie,
      },
    });

    const res = await getApplicantDocumentMetadataHandler(req, {
      params: Promise.resolve({ id: uploadedDocId }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.id).toBe(uploadedDocId);
    expect(data.document_status).toBe("AVAILABLE");
  });

  // =========================================================================
  // 3. Document Download via BFF (Streaming Binary)
  // =========================================================================

  it("3.1 Applicant downloads verified document with security headers", async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/applicant/documents/${uploadedDocId}/download`,
      {
        method: "GET",
        headers: {
          Cookie: applicantCookie,
        },
      }
    );

    const res = await getApplicantDocumentDownloadHandler(req, {
      params: Promise.resolve({ id: uploadedDocId }),
    });
    expect(res.status).toBe(200);

    const disposition = res.headers.get("content-disposition");
    expect(disposition).toContain("attachment");
    expect(disposition).toContain("my_passport.pdf");

    const nosniff = res.headers.get("x-content-type-options");
    expect(nosniff).toBe("nosniff");

    const cacheControl = res.headers.get("cache-control");
    expect(cacheControl).toContain("no-store");

    const downloadedBytes = Buffer.from(await res.arrayBuffer());
    expect(downloadedBytes.length).toBe(validPdfBytes.length);
    expect(downloadedBytes.toString("utf-8")).toBe(validPdfBytes.toString("utf-8"));
  });

  // =========================================================================
  // 4. Document Request Workflow via BFF
  // =========================================================================

  it("4.1 Admin creates document request for applicant via BFF", async () => {
    const req = new NextRequest("http://localhost:3000/api/admin/documents/requests", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Cookie: adminCookie,
        "X-CSRF-Token": adminCsrf,
      },
      body: JSON.stringify({
        applicant_id: applicantId,
        category: "FINANCIAL",
        title: "Recent Bank Statement (3 Months)",
        instructions: "Please upload official bank statements showing funds.",
      }),
    });

    const res = await postAdminDocumentRequestsHandler(req);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.id).toBeDefined();
    createdRequestId = data.id;
    expect(data.status).toBe("REQUESTED");
    expect(data.category).toBe("FINANCIAL");
  });

  it("4.2 Applicant views pending document requests via BFF", async () => {
    const req = new NextRequest("http://localhost:3000/api/applicant/documents/requests", {
      method: "GET",
      headers: {
        Cookie: applicantCookie,
      },
    });

    const res = await getApplicantDocumentRequestsHandler(req);
    expect(res.status).toBe(200);
    const list = await res.json();
    expect(Array.isArray(list)).toBe(true);

    const docReq = list.find((r: { id: string }) => r.id === createdRequestId);
    expect(docReq).toBeDefined();
    expect(docReq.status).toBe("REQUESTED");
    expect(docReq.title).toBe("Recent Bank Statement (3 Months)");
  });

  // =========================================================================
  // 5. Admin Document Management via BFF
  // =========================================================================

  it("5.1 Admin lists documents and inspects internal detail with scan results", async () => {
    // List
    const listReq = new NextRequest("http://localhost:3000/api/admin/documents", {
      method: "GET",
      headers: {
        Cookie: adminCookie,
      },
    });
    const listRes = await getAdminDocumentsHandler(listReq);
    expect(listRes.status).toBe(200);
    const list = await listRes.json();
    expect(Array.isArray(list)).toBe(true);
    expect(list.length).toBeGreaterThanOrEqual(1);

    // Detail
    const detailReq = new NextRequest(`http://localhost:3000/api/admin/documents/${uploadedDocId}`, {
      method: "GET",
      headers: {
        Cookie: adminCookie,
      },
    });
    const detailRes = await getAdminDocumentDetailHandler(detailReq, {
      params: Promise.resolve({ id: uploadedDocId }),
    });
    expect(detailRes.status).toBe(200);
    const detail = await detailRes.json();
    expect(detail.id).toBe(uploadedDocId);
    expect(Array.isArray(detail.versions)).toBe(true);
    expect(detail.versions.length).toBe(1);
    expect(Array.isArray(detail.scan_results)).toBe(true);
    expect(detail.scan_results.length).toBeGreaterThanOrEqual(1);
    expect(detail.scan_results[0].signature_verified).toBe(true);
    expect(detail.scan_results[0].malware_detected).toBe(false);
  });

  it("5.2 Admin downloads document with security headers via BFF", async () => {
    const req = new NextRequest(`http://localhost:3000/api/admin/documents/${uploadedDocId}/download`, {
      method: "GET",
      headers: {
        Cookie: adminCookie,
      },
    });

    const res = await getAdminDocumentDownloadHandler(req, {
      params: Promise.resolve({ id: uploadedDocId }),
    });
    expect(res.status).toBe(200);
    const downloadedBytes = Buffer.from(await res.arrayBuffer());
    expect(downloadedBytes.length).toBe(validPdfBytes.length);
  });

  // =========================================================================
  // 6. Security & Defense In Depth via BFF
  // =========================================================================

  it("6.1 Unauthenticated requests are rejected with 401", async () => {
    const req = new NextRequest("http://localhost:3000/api/applicant/documents", {
      method: "GET",
    });

    const res = await getApplicantDocumentsHandler(req);
    expect(res.status).toBe(401);
  });

  it("6.2 Cross-origin upload requests are rejected by BFF origin validation", async () => {
    const formData = new FormData();
    const blob = new Blob([validPdfBytes], { type: "application/pdf" });
    formData.append("file", blob, "passport.pdf");
    formData.append("category", "IDENTITY");

    const req = new NextRequest("http://localhost:3000/api/applicant/documents", {
      method: "POST",
      headers: {
        Origin: "https://malicious-attacker-site.com",
        Cookie: applicantCookie,
        "X-CSRF-Token": applicantCsrf,
      },
      body: formData,
    });

    const res = await postApplicantDocumentUploadHandler(req);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error?.code).toBe("CSRF_ORIGIN_MISMATCH");
  });
});
