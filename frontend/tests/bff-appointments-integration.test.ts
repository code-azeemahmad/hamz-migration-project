/** @vitest-environment node */
import { describe, it, expect, beforeAll } from "vitest";
import crypto from "node:crypto";
import { execSync } from "node:child_process";
import { NextRequest } from "next/server";

// Route handlers under test
import { GET as getConsultationTypesHandler } from "@/app/api/public/booking/consultation-types/route";
import { GET as getSlotsHandler } from "@/app/api/public/booking/slots/route";
import {
  GET as getApplicantAppointmentsHandler,
  POST as postApplicantBookingHandler,
} from "@/app/api/applicant/appointments/route";
import { GET as getApplicantAppointmentDetailHandler } from "@/app/api/applicant/appointments/[id]/route";
import { POST as postApplicantRescheduleHandler } from "@/app/api/applicant/appointments/[id]/reschedule/route";
import { POST as postApplicantCancelHandler } from "@/app/api/applicant/appointments/[id]/cancel/route";
import { GET as getAdminAppointmentsHandler } from "@/app/api/admin/appointments/route";
import { POST as postAdminOverrideHandler } from "@/app/api/admin/appointments/[id]/override/route";
import { GET as getAdminSyncStatusHandler } from "@/app/api/admin/appointments/sync-status/route";
import { POST as postAdminSyncTriggerHandler } from "@/app/api/admin/appointments/sync-trigger/route";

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

describe("WP12 Appointment Scheduling & Calendar BFF Integration", () => {
  const testRunId = crypto.randomBytes(4).toString("hex");
  const applicantEmail = `app.wp12.${testRunId}@example.com`;
  const applicantPw = "Applicant!Passw0rd#2026";
  let applicantCookie = "";
  let applicantCsrf = "";

  const adminEmail = `admin.wp12.${testRunId}@example.com`;
  const adminPw = "Admin!Passw0rd#2026";
  const mfaSecret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
  let adminCookie = "";
  let adminCsrf = "";

  let consultationTypeId = "";
  let consultantId = "";
  let bookedAppointmentId = "";
  let availableSlots: Array<{ starts_at: string; ends_at: string }> = [];

  beforeAll(async () => {
    // 1. Provision pre-verified Applicant, Admin, and Consultant in DB using backend script
    const pyOutput = execSync(
      `cd ../backend && .venv/bin/python -c "
from datetime import time
from app.db.session import engine
from sqlalchemy.orm import Session
from sqlalchemy import select
from app.models.identity import User, Role, UserRole, UserMfaMethod
from app.models.intake import Applicant
from app.models.appointments import ConsultantAvailabilityRule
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
        full_name='WP12 BFF Applicant',
        status=UserStatus.ACTIVE,
    )
    db.add(app_u)
    db.flush()
    r_app = db.scalar(select(Role).where(Role.code == 'applicant'))
    if r_app:
        db.add(UserRole(user_id=app_u.id, role_id=r_app.id))
    applicant = Applicant(
        user_id=app_u.id,
        full_name='WP12 BFF Applicant',
        email_normalized='${applicantEmail}',
        status=ApplicantStatus.ACTIVE,
    )
    db.add(applicant)

    # 2. Admin (super_admin with MFA enabled)
    admin_u = User(
        email='${adminEmail}',
        email_normalized='${adminEmail}',
        password_hash=hash_password('${adminPw}'),
        full_name='WP12 BFF Admin',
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

    # 3. Dedicated Consultant with daily availability
    cons_u = User(
        email='cons.wp12.${testRunId}@example.com',
        email_normalized='cons.wp12.${testRunId}@example.com',
        password_hash=hash_password('Valid!Passw0rd#2026'),
        full_name='WP12 BFF Consultant',
        status=UserStatus.ACTIVE,
    )
    db.add(cons_u)
    db.flush()
    r_cons = db.scalar(select(Role).where(Role.code == 'consultant'))
    if r_cons:
        db.add(UserRole(user_id=cons_u.id, role_id=r_cons.id))
    for dow in range(7):
        db.add(ConsultantAvailabilityRule(
            consultant_user_id=cons_u.id,
            iana_timezone='Australia/Melbourne',
            day_of_week=dow,
            local_start_time=time(8, 0),
            local_end_time=time(18, 0),
            is_active=True,
        ))
    db.commit()
    print(f'CONSULTANT_ID:{cons_u.id}')
"`,
      { encoding: "utf-8" }
    );

    const match = pyOutput.match(/CONSULTANT_ID:([a-f0-9-]+)/);
    if (match) {
      consultantId = match[1];
    }

    // 2. Login as applicant
    const appLoginReq = new NextRequest("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ email: applicantEmail, password: applicantPw }),
    });
    const appLoginRes = await loginHandler(appLoginReq);
    expect(appLoginRes.status).toBe(200);
    applicantCookie = extractCookie(appLoginRes);
    const appLoginData = await appLoginRes.json();
    applicantCsrf = appLoginData.csrf_token || "";

    // 3. Login as admin with MFA
    const adminLoginReq = new NextRequest("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ email: adminEmail, password: adminPw }),
    });
    const adminLoginRes = await loginHandler(adminLoginReq);
    expect(adminLoginRes.status).toBe(200);
    const adminPartialCookie = extractCookie(adminLoginRes);
    const adminLoginData = await adminLoginRes.json();
    expect(adminLoginData.mfa_required).toBe(true);

    const totpCode = computeTotp(mfaSecret);
    const mfaReq = new Request("http://localhost:3000/api/auth/mfa/verify", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Cookie: adminPartialCookie,
        "X-CSRF-Token": adminLoginData.csrf_token,
      },
      body: JSON.stringify({ code: totpCode }),
    });
    const mfaRes = await mfaVerifyHandler(mfaReq as unknown as NextRequest);
    expect(mfaRes.status).toBe(200);
    adminCookie = extractCookie(mfaRes);
    const mfaData = await mfaRes.json();
    adminCsrf = mfaData.csrf_token || "";
  });

  it("1. discovers publicly bookable consultation types via BFF", async () => {
    const req = new NextRequest(
      "http://localhost:3000/api/public/booking/consultation-types",
      { method: "GET" }
    );
    const res = await getConsultationTypesHandler(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.length).toBeGreaterThanOrEqual(2);
    consultationTypeId = data[0].id;
  });

  it("2. queries available slots in applicant timezone via BFF", async () => {
    // Hermetic future window: 3 to 7 days ahead to ensure >24h notice rule safety
    const startDate = new Date(Date.now() + 3 * 86400000).toISOString().split("T")[0];
    const endDate = new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0];
    const req = new NextRequest(
      `http://localhost:3000/api/public/booking/slots?consultation_type_id=${consultationTypeId}&start_date=${startDate}&end_date=${endDate}&timezone=Australia/Melbourne&consultant_user_id=${consultantId}`,
      { method: "GET" }
    );
    const res = await getSlotsHandler(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveProperty("slots");
    expect(data).toHaveProperty("timezone", "Australia/Melbourne");
    availableSlots = data.slots;
    expect(availableSlots.length).toBeGreaterThanOrEqual(2);
  });

  it("3. books an appointment via applicant BFF endpoint", async () => {
    const slotToBook = availableSlots[0].starts_at;

    const req = new NextRequest(
      "http://localhost:3000/api/applicant/appointments",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:3000",
          Cookie: applicantCookie,
          "X-CSRF-Token": applicantCsrf,
        },
        body: JSON.stringify({
          consultation_type_id: consultationTypeId,
          consultant_user_id: consultantId,
          starts_at: slotToBook,
          applicant_timezone: "Australia/Melbourne",
          meeting_mode: "ONLINE_VIDEO",
        }),
      }
    );
    const res = await postApplicantBookingHandler(req);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.status).toBe("CONFIRMED");
    expect(data.meeting_details).toBeDefined();
    expect(data.meeting_details.join_url).toContain("meet.google.com");
    bookedAppointmentId = data.id;
  });

  it("4. retrieves booked appointments for applicant via BFF", async () => {
    const req = new NextRequest(
      "http://localhost:3000/api/applicant/appointments",
      {
        method: "GET",
        headers: {
          Cookie: applicantCookie,
        },
      }
    );
    const res = await getApplicantAppointmentsHandler(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.some((a: Record<string, unknown>) => a.id === bookedAppointmentId)).toBe(true);
  });

  it("5. retrieves appointment detail by ID via applicant BFF", async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/applicant/appointments/${bookedAppointmentId}`,
      {
        method: "GET",
        headers: {
          Cookie: applicantCookie,
        },
      }
    );
    const res = await getApplicantAppointmentDetailHandler(req, {
      params: Promise.resolve({ id: bookedAppointmentId }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.id).toBe(bookedAppointmentId);
    expect(data.status).toBe("CONFIRMED");
  });

  it("6. reschedules appointment via applicant BFF", async () => {
    const newSlot = availableSlots[availableSlots.length - 1].starts_at;

    const req = new NextRequest(
      `http://localhost:3000/api/applicant/appointments/${bookedAppointmentId}/reschedule`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:3000",
          Cookie: applicantCookie,
          "X-CSRF-Token": applicantCsrf,
        },
        body: JSON.stringify({
          new_starts_at: newSlot,
          applicant_timezone: "Australia/Melbourne",
          reason: "Need to reschedule to alternative open slot",
        }),
      }
    );
    const res = await postApplicantRescheduleHandler(req, {
      params: Promise.resolve({ id: bookedAppointmentId }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.id).toBe(bookedAppointmentId);
    expect(data.status).toBe("CONFIRMED");
  });

  it("7. lists all appointments via admin BFF query", async () => {
    const req = new NextRequest(
      "http://localhost:3000/api/admin/appointments",
      {
        method: "GET",
        headers: {
          Cookie: adminCookie,
        },
      }
    );
    const res = await getAdminAppointmentsHandler(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.some((a: Record<string, unknown>) => a.id === bookedAppointmentId)).toBe(true);
  });

  it("8. overrides appointment meeting link via admin BFF", async () => {
    const overrideUrl = "https://meet.google.com/override-abc-xyz";
    const req = new NextRequest(
      `http://localhost:3000/api/admin/appointments/${bookedAppointmentId}/override`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:3000",
          Cookie: adminCookie,
          "X-CSRF-Token": adminCsrf,
        },
        body: JSON.stringify({
          manual_meeting_url: overrideUrl,
          reason: "Admin manual link override test",
        }),
      }
    );
    const res = await postAdminOverrideHandler(req, {
      params: Promise.resolve({ id: bookedAppointmentId }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.meeting_details.join_url).toBe(overrideUrl);
  });

  it("9. fetches calendar sync status via admin BFF", async () => {
    const req = new NextRequest(
      "http://localhost:3000/api/admin/appointments/sync-status",
      {
        method: "GET",
        headers: {
          Cookie: adminCookie,
        },
      }
    );
    const res = await getAdminSyncStatusHandler(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.length).toBeGreaterThanOrEqual(1);
    expect(data[0]).toHaveProperty("sync_status");
  });

  it("10. triggers calendar sync sweep via admin BFF endpoint", async () => {
    const req = new NextRequest(
      "http://localhost:3000/api/admin/appointments/sync-trigger",
      {
        method: "POST",
        headers: {
          Origin: "http://localhost:3000",
          Cookie: adminCookie,
          "X-CSRF-Token": adminCsrf,
        },
      }
    );
    const res = await postAdminSyncTriggerHandler(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe("OK");
    expect(data).toHaveProperty("synced_connections");
    expect(data).toHaveProperty("recreated_events");
  });

  it("11. cancels appointment via applicant self-service BFF", async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/applicant/appointments/${bookedAppointmentId}/cancel`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:3000",
          Cookie: applicantCookie,
          "X-CSRF-Token": applicantCsrf,
        },
        body: JSON.stringify({
          reason: "Applicant rescheduled externally",
        }),
      }
    );
    const res = await postApplicantCancelHandler(req, {
      params: Promise.resolve({ id: bookedAppointmentId }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe("CANCELLED");
  });
});
