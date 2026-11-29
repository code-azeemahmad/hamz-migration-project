/** @vitest-environment node */
import { describe, it, expect, beforeAll } from "vitest";
import crypto from "node:crypto";
import { execSync } from "node:child_process";
import { NextRequest } from "next/server";

// Route handlers under test
import { GET as getApplicantNotificationsHandler } from "@/app/api/applicant/notifications/route";
import { PATCH as patchNotificationReadHandler } from "@/app/api/applicant/notifications/[id]/read/route";
import { GET as getAdminJobStatusHandler } from "@/app/api/admin/jobs/status/route";
import { POST as postAdminJobSweepHandler } from "@/app/api/admin/jobs/sweep/route";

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

describe("WP13 Communications & Background Jobs BFF Integration", () => {
  const testRunId = crypto.randomBytes(4).toString("hex");
  const applicantEmail = `app.wp13.${testRunId}@example.com`;
  const applicantPw = "Applicant!Passw0rd#2026";
  let applicantCookie = "";
  let applicantCsrf = "";

  const adminEmail = `admin.wp13.${testRunId}@example.com`;
  const adminPw = "Admin!Passw0rd#2026";
  const mfaSecret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
  let adminCookie = "";
  let adminCsrf = "";

  let notificationId = "";

  beforeAll(async () => {
    // 1. Provision Applicant, Admin, and sample Notification via backend script
    const pyOutput = execSync(
      `cd ../backend && .venv/bin/python -c "
import json
from app.db.session import engine
from sqlalchemy.orm import Session
from sqlalchemy import select
from app.models.identity import User, Role, UserRole, UserMfaMethod
from app.models.intake import Applicant
from app.models.operations import Notification, BackgroundJob
from app.models.enums import UserStatus, MfaType, ApplicantStatus, DeliveryStatus, NotificationChannel
from app.security.passwords import hash_password
from app.security.encryption import LocalFernetEncryptor

fernet = LocalFernetEncryptor()

with Session(engine) as db:
    # 1. Applicant
    app_u = User(
        email='${applicantEmail}',
        email_normalized='${applicantEmail}',
        password_hash=hash_password('${applicantPw}'),
        full_name='WP13 BFF Applicant',
        status=UserStatus.ACTIVE,
    )
    db.add(app_u)
    db.flush()
    r_app = db.scalar(select(Role).where(Role.code == 'applicant'))
    if r_app:
        db.add(UserRole(user_id=app_u.id, role_id=r_app.id))
    applicant = Applicant(
        user_id=app_u.id,
        full_name='WP13 BFF Applicant',
        email_normalized='${applicantEmail}',
        status=ApplicantStatus.ACTIVE,
    )
    db.add(applicant)
    db.flush()

    # Create sample notification for applicant
    notif = Notification(
        user_id=app_u.id,
        applicant_id=applicant.id,
        channel=NotificationChannel.EMAIL,
        template_code='APPOINTMENT_CONFIRMATION',
        subject='Confirmed: Consultation with HAMZ Migration (HAMZ-APPT-BFF)',
        status=DeliveryStatus.QUEUED,
        attempts=0,
    )
    db.add(notif)
    db.flush()

    job = BackgroundJob(
        job_type='SEND_EMAIL',
        payload_json={
            'notification_id': str(notif.id),
            'recipient_email': '${applicantEmail}',
            'recipient_name': 'WP13 BFF Applicant',
            'template_code': 'APPOINTMENT_CONFIRMATION',
            'template_context': {'reference': 'HAMZ-APPT-BFF'},
        },
        status=DeliveryStatus.QUEUED,
        attempts=0,
    )
    db.add(job)

    # 2. Admin with MFA
    adm_u = User(
        email='${adminEmail}',
        email_normalized='${adminEmail}',
        password_hash=hash_password('${adminPw}'),
        full_name='WP13 BFF Admin',
        status=UserStatus.ACTIVE,
        mfa_enabled=True,
    )
    db.add(adm_u)
    db.flush()
    r_adm = db.scalar(select(Role).where(Role.code == 'super_admin'))
    if r_adm:
        db.add(UserRole(user_id=adm_u.id, role_id=r_adm.id))
    mfa = UserMfaMethod(
        user_id=adm_u.id,
        method_type=MfaType.TOTP,
        secret_ciphertext=fernet.encrypt('${mfaSecret}'),
        is_active=True,
    )
    db.add(mfa)
    db.commit()

    print(json.dumps({
        'notification_id': str(notif.id),
    }))
"`
    ).toString();

    const created = JSON.parse(pyOutput.trim().split("\n").pop() || "{}");
    notificationId = created.notification_id;

    // 2. Login Applicant
    const loginReq = new NextRequest("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: applicantEmail, password: applicantPw }),
    });
    const loginRes = await loginHandler(loginReq);
    expect(loginRes.status).toBe(200);
    applicantCookie = extractCookie(loginRes);
    const loginJson = await loginRes.json();
    applicantCsrf = loginJson.csrf_token;

    // 3. Login Admin (Step 1 -> MFA -> Step 2)
    const adminLoginReq = new NextRequest("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ email: adminEmail, password: adminPw }),
    });
    const adminLoginRes = await loginHandler(adminLoginReq);
    expect(adminLoginRes.status).toBe(200);
    const tempAdminCookie = extractCookie(adminLoginRes);
    const adminLoginData = await adminLoginRes.json();
    expect(adminLoginData.mfa_required).toBe(true);

    const totpCode = computeTotp(mfaSecret);
    const mfaVerifyReq = new NextRequest("http://localhost:3000/api/auth/mfa/verify", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Cookie: tempAdminCookie,
        "X-CSRF-Token": adminLoginData.csrf_token,
      },
      body: JSON.stringify({ code: totpCode }),
    });
    const mfaVerifyRes = await mfaVerifyHandler(mfaVerifyReq);
    expect(mfaVerifyRes.status).toBe(200);
    adminCookie = extractCookie(mfaVerifyRes);
    const mfaJson = await mfaVerifyRes.json();
    adminCsrf = mfaJson.csrf_token;
  });

  // -------------------------------------------------------------------------
  // 1. Applicant Notifications Retrieval & Marking Read
  // -------------------------------------------------------------------------
  it("allows applicant to list notifications via BFF", async () => {
    const req = new NextRequest("http://localhost:3000/api/applicant/notifications", {
      method: "GET",
      headers: { Cookie: applicantCookie },
    });
    const res = await getApplicantNotificationsHandler(req);
    expect(res.status).toBe(200);

    const items = await res.json();
    expect(Array.isArray(items)).toBe(true);
    expect(items.length).toBeGreaterThanOrEqual(1);

    const notif = items.find((n: { id: string }) => n.id === notificationId);
    expect(notif).toBeDefined();
    expect(notif.template_code).toBe("APPOINTMENT_CONFIRMATION");
    expect(notif.status).toBe("QUEUED");
  });

  it("allows applicant to mark a notification as read with CSRF", async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/applicant/notifications/${notificationId}/read`,
      {
        method: "PATCH",
        headers: {
          Cookie: applicantCookie,
          "X-CSRF-Token": applicantCsrf,
        },
      }
    );
    const res = await patchNotificationReadHandler(req, {
      params: Promise.resolve({ id: notificationId }),
    });
    expect(res.status).toBe(200);

    const updated = await res.json();
    expect(updated.id).toBe(notificationId);
    expect(updated.read_at).not.toBeNull();
  });

  // -------------------------------------------------------------------------
  // 2. Admin Jobs Status & Sweep
  // -------------------------------------------------------------------------
  it("allows admin to inspect background jobs queue status", async () => {
    const req = new NextRequest("http://localhost:3000/api/admin/jobs/status", {
      method: "GET",
      headers: { Cookie: adminCookie },
    });
    const res = await getAdminJobStatusHandler(req);
    expect(res.status).toBe(200);

    const stats = await res.json();
    expect(stats).toHaveProperty("jobs_queued");
    expect(stats).toHaveProperty("notifications_queued");
    expect(stats).toHaveProperty("reminders_queued");
    expect(typeof stats.jobs_queued).toBe("number");
  });

  it("forbids non-staff applicants from querying admin jobs status", async () => {
    const req = new NextRequest("http://localhost:3000/api/admin/jobs/status", {
      method: "GET",
      headers: { Cookie: applicantCookie },
    });
    const res = await getAdminJobStatusHandler(req);
    expect(res.status).toBe(403);
  });

  it("allows admin to trigger an on-demand worker sweep with CSRF", async () => {
    const req = new NextRequest("http://localhost:3000/api/admin/jobs/sweep", {
      method: "POST",
      headers: {
        Cookie: adminCookie,
        "X-CSRF-Token": adminCsrf,
      },
    });
    const res = await postAdminJobSweepHandler(req);
    expect(res.status).toBe(200);

    const sweepData = await res.json();
    expect(sweepData.status).toBe("OK");
    expect(sweepData).toHaveProperty("jobs_processed");
    expect(sweepData).toHaveProperty("reminders_processed");
    expect(sweepData).toHaveProperty("duration_seconds");
  });
});
