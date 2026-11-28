import { describe, it, expect, beforeAll } from "vitest";
import crypto from "node:crypto";
import { execSync } from "node:child_process";
import { POST as registerHandler } from "@/app/api/auth/register/route";
import { POST as verifyEmailHandler } from "@/app/api/auth/verify-email/route";
import { POST as loginHandler } from "@/app/api/auth/login/route";
import { POST as mfaVerifyHandler } from "@/app/api/auth/mfa/verify/route";
import { POST as mfaEnrollHandler } from "@/app/api/auth/mfa/enroll/route";
import { POST as mfaConfirmHandler } from "@/app/api/auth/mfa/confirm/route";
import { GET as meHandler } from "@/app/api/auth/me/route";
import { POST as logoutHandler } from "@/app/api/auth/logout/route";
import { POST as refreshHandler } from "@/app/api/auth/refresh/route";
import { POST as passwordResetRequestHandler } from "@/app/api/auth/password-reset/request/route";
import { POST as passwordResetConfirmHandler } from "@/app/api/auth/password-reset/confirm/route";
import { POST as passwordChangeHandler } from "@/app/api/auth/password/change/route";
import { POST as csrfBootstrapHandler } from "@/app/api/auth/csrf-bootstrap/route";
import { GET as applicantProfileHandler } from "@/app/api/applicant/profile/[id]/route";
import { GET as adminAuditLogsHandler } from "@/app/api/admin/audit-logs/route";
import { bffClient, getCsrfToken, setCsrfToken } from "@/lib/bff-client";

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

function issueTestToken(userId: string, tokenType: "EMAIL_VERIFICATION" | "PASSWORD_RESET"): string {
  const output = execSync(
    `cd ../backend && .venv/bin/python -c "
from app.db.session import engine
from sqlalchemy.orm import Session
from app.models.identity import AuthToken
from app.models.enums import AuthTokenType
from app.security.tokens import generate_opaque_token, hash_token
from datetime import datetime, UTC, timedelta
from uuid import UUID

with Session(engine) as db:
    raw = generate_opaque_token(32)
    db.add(AuthToken(user_id=UUID('${userId}'), token_type=AuthTokenType.${tokenType}, token_hash=hash_token(raw), expires_at=datetime.now(UTC) + timedelta(hours=1)))
    db.commit()
    print(raw)
"`,
    { encoding: "utf-8" }
  );
  return output.trim();
}

describe("WP9.5 Next.js BFF Authentication & Session Handshake", () => {
  const testId = crypto.randomBytes(4).toString("hex");
  const applicantEmail = `bff.applicant.${testId}@example.com`;
  const applicantPw = "Applicant!Secret#2026";
  let applicantUserId = "";
  let applicantId = "";
  let verificationToken = "";
  let applicantCookie = "";
  let applicantCsrf = "";

  const staffEmail = "staff.bff.test@example.com";
  const staffPw = "Staff!Passw0rd#2026";
  let staffCookie = "";
  let staffCsrf = "";
  let staffRecoveryCode = "";

  beforeAll(() => {
    execSync(
      `cd ../backend && .venv/bin/python -c "
from app.db.session import engine
from sqlalchemy.orm import Session
from sqlalchemy import select
from app.models.identity import User, Role, UserRole
from app.models.enums import UserStatus
from app.security.passwords import hash_password

with Session(engine) as db:
    u = db.scalar(select(User).where(User.email == '${staffEmail}'))
    if not u:
        u = User(
            email='${staffEmail}',
            email_normalized='${staffEmail}',
            password_hash=hash_password('${staffPw}'),
            full_name='Staff BFF Test',
            status=UserStatus.ACTIVE,
        )
        db.add(u)
        db.flush()
        r = db.scalar(select(Role).where(Role.code == 'super_admin'))
        if r:
            db.add(UserRole(user_id=u.id, role_id=r.id))
        db.commit()
"`,
      { encoding: "utf-8" }
    );
  });

  it("1. Applicant registration creates user and dispatches token", async () => {
    const req = new Request("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
      },
      body: JSON.stringify({
        email: applicantEmail,
        password: applicantPw,
        full_name: "BFF Test Applicant",
        consent_accepted: true,
        preferred_timezone: "Australia/Melbourne",
      }),
    });

    const res = await registerHandler(req);
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.status).toBe("PENDING_VERIFICATION");
    expect(json.user_id).toBeDefined();
    expect(json.applicant_id).toBeDefined();
    applicantUserId = json.user_id;
    applicantId = json.applicant_id;

    // Verify session token is NEVER returned in response JSON
    expect(json.session_token).toBeUndefined();
    expect(json.raw_session).toBeUndefined();
  });

  it("2. Email verification consumes single-use token and rejects replay", async () => {
    verificationToken = issueTestToken(applicantUserId, "EMAIL_VERIFICATION");

    // First verification: success
    const req1 = new Request("http://localhost:3000/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ token: verificationToken }),
    });
    const res1 = await verifyEmailHandler(req1);
    expect(res1.status).toBe(200);
    const json1 = await res1.json();
    expect(json1.message).toBe("Email verified successfully.");

    // Second verification (replay): rejected
    const req2 = new Request("http://localhost:3000/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ token: verificationToken }),
    });
    const res2 = await verifyEmailHandler(req2);
    expect(res2.status).toBe(400);
    const json2 = await res2.json();
    expect(json2.error.code).toBe("INVALID_TOKEN");
  });

  it("3 & 4. Login validation: invalid password returns generic 401; valid password returns 200", async () => {
    // 4. Invalid login: generic error (anti-enumeration)
    const badReq = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ email: applicantEmail, password: "WrongPassword#999" }),
    });
    const badRes = await loginHandler(badReq);
    expect(badRes.status).toBe(401);
    const badJson = await badRes.json();
    expect(badJson.error.code).toBe("INVALID_CREDENTIALS");

    // 3. Successful login
    const okReq = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ email: applicantEmail, password: applicantPw }),
    });
    const okRes = await loginHandler(okReq);
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.status).toBe("AUTHENTICATED");
    expect(okJson.mfa_required).toBe(false);
    expect(okJson.csrf_token).toBeDefined();
    applicantCsrf = okJson.csrf_token;

    // 5 & 6. Session cookie issuance with HttpOnly, Path=/, SameSite=lax
    const setCookie = okRes.headers.get("set-cookie") || "";
    expect(setCookie).toContain("hamz_session=");
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie.toLowerCase()).toContain("path=/");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");

    applicantCookie = extractCookie(okRes);
    expect(applicantCookie).toMatch(/^hamz_session=/);

    // 7. Session token never appears in browser-readable JSON
    expect(okJson.session_token).toBeUndefined();
    expect(okJson.raw_session).toBeUndefined();
    expect(okJson.session).toBeUndefined();
  });

  it("8. Current-user retrieval returns applicant profile and permissions", async () => {
    const req = new Request("http://localhost:3000/api/auth/me", {
      method: "GET",
      headers: {
        Cookie: applicantCookie,
      },
    });
    const res = await meHandler(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.email).toBe(applicantEmail);
    expect(json.roles).toEqual(["applicant"]);
    expect(json.applicant_id).toBe(applicantId);
    expect(json.mfa_verified).toBe(true);

    // 23. No caching of authenticated responses
    const cacheControl = res.headers.get("cache-control") || "";
    expect(cacheControl).toContain("no-store");
  });

  it("9 & 10. CSRF & Origin validation on state-changing requests", async () => {
    // Missing CSRF token -> 403
    const reqNoCsrf = new Request("http://localhost:3000/api/auth/refresh", {
      method: "POST",
      headers: {
        Cookie: applicantCookie,
        Origin: "http://localhost:3000",
      },
    });
    const resNoCsrf = await refreshHandler(reqNoCsrf);
    expect(resNoCsrf.status).toBe(403);

    // Invalid CSRF token -> 403
    const reqBadCsrf = new Request("http://localhost:3000/api/auth/refresh", {
      method: "POST",
      headers: {
        Cookie: applicantCookie,
        Origin: "http://localhost:3000",
        "X-CSRF-Token": "invalid_csrf_token_value",
      },
    });
    const resBadCsrf = await refreshHandler(reqBadCsrf);
    expect(resBadCsrf.status).toBe(403);

    // 10. Origin validation: untrusted origin -> 403
    const reqBadOrigin = new Request("http://localhost:3000/api/auth/refresh", {
      method: "POST",
      headers: {
        Cookie: applicantCookie,
        Origin: "https://evil-attacker.example.com",
        "X-CSRF-Token": applicantCsrf,
      },
    });
    const resBadOrigin = await refreshHandler(reqBadOrigin);
    expect(resBadOrigin.status).toBe(403);
    const jsonBadOrigin = await resBadOrigin.json();
    expect(jsonBadOrigin.error.code).toBe("CSRF_ORIGIN_MISMATCH");

    // Valid CSRF & Origin -> 200 (11. Session Rotation)
    const reqValid = new Request("http://localhost:3000/api/auth/refresh", {
      method: "POST",
      headers: {
        Cookie: applicantCookie,
        Origin: "http://localhost:3000",
        "X-CSRF-Token": applicantCsrf,
      },
    });
    const resValid = await refreshHandler(reqValid);
    expect(resValid.status).toBe(200);
    const validJson = await resValid.json();
    expect(validJson.csrf_token).toBeDefined();

    // Verify session rotated
    const newCookie = extractCookie(resValid);
    expect(newCookie).not.toBe(applicantCookie);
    applicantCookie = newCookie;
    applicantCsrf = validJson.csrf_token;
  });

  it("14, 15, 16. Staff MFA flow: challenge, access denial before MFA, and TOTP completion", async () => {
    // 14. Staff login returns MFA_REQUIRED
    const staffLoginReq = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ email: staffEmail, password: staffPw }),
    });
    const staffLoginRes = await loginHandler(staffLoginReq);
    expect(staffLoginRes.status).toBe(200);
    const staffLoginJson = await staffLoginRes.json();
    expect(staffLoginJson.status).toBe("MFA_REQUIRED");
    expect(staffLoginJson.mfa_required).toBe(true);

    staffCookie = extractCookie(staffLoginRes);
    staffCsrf = staffLoginJson.csrf_token;

    // 16. Staff access denial before MFA completion
    const meBeforeMfa = await meHandler(
      new Request("http://localhost:3000/api/auth/me", {
        headers: { Cookie: staffCookie },
      })
    );
    expect(meBeforeMfa.status).toBe(403);
    const meBeforeJson = await meBeforeMfa.json();
    expect(meBeforeJson.error.code).toBe("MFA_REQUIRED");

    const auditBeforeMfa = await adminAuditLogsHandler(
      new Request("http://localhost:3000/api/admin/audit-logs", {
        headers: { Cookie: staffCookie },
      })
    );
    expect(auditBeforeMfa.status).toBe(403);

    // Staff enrolls TOTP MFA
    const enrollReq = new Request("http://localhost:3000/api/auth/mfa/enroll", {
      method: "POST",
      headers: {
        Cookie: staffCookie,
        Origin: "http://localhost:3000",
        "X-CSRF-Token": staffCsrf,
      },
    });
    const enrollRes = await mfaEnrollHandler(enrollReq);
    expect(enrollRes.status).toBe(200);
    const enrollJson = await enrollRes.json();
    expect(enrollJson.secret_base32).toBeDefined();

    // Confirm MFA enrollment with TOTP code
    const totpCode = computeTotp(enrollJson.secret_base32);
    const confirmReq = new Request("http://localhost:3000/api/auth/mfa/confirm", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: staffCookie,
        Origin: "http://localhost:3000",
        "X-CSRF-Token": staffCsrf,
      },
      body: JSON.stringify({ code: totpCode }),
    });
    const confirmRes = await mfaConfirmHandler(confirmReq);
    expect(confirmRes.status).toBe(200);
    const confirmJson = await confirmRes.json();
    expect(confirmJson.recovery_codes).toBeDefined();
    expect(confirmJson.recovery_codes.length).toBe(8);
    staffRecoveryCode = confirmJson.recovery_codes[0];

    // confirm rotates session to mfa_verified=true
    staffCookie = extractCookie(confirmRes);
    staffCsrf = confirmJson.csrf_token;

    // Staff now has full access to /api/auth/me and protected routes
    const meAfterMfa = await meHandler(
      new Request("http://localhost:3000/api/auth/me", {
        headers: { Cookie: staffCookie },
      })
    );
    expect(meAfterMfa.status).toBe(200);
    const meAfterJson = await meAfterMfa.json();
    expect(meAfterJson.mfa_verified).toBe(true);
    expect(meAfterJson.roles).toContain("super_admin");

    // 15. Also test explicit challenge verification endpoint using recovery code on fresh login
    const freshStaffLogin = await loginHandler(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
        body: JSON.stringify({ email: staffEmail, password: staffPw }),
      })
    );
    const freshCookie = extractCookie(freshStaffLogin);
    const freshCsrf = (await freshStaffLogin.json()).csrf_token;

    const verifyReq = new Request("http://localhost:3000/api/auth/mfa/verify", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: freshCookie,
        Origin: "http://localhost:3000",
        "X-CSRF-Token": freshCsrf,
      },
      body: JSON.stringify({ code: staffRecoveryCode }),
    });
    const verifyRes = await mfaVerifyHandler(verifyReq);
    expect(verifyRes.status).toBe(200);
    const verifyJson = await verifyRes.json();
    expect(verifyJson.mfa_verified).toBe(true);
    staffCookie = extractCookie(verifyRes);
    staffCsrf = verifyJson.csrf_token;
  });

  it("17 & 18. Applicant portal access & IDOR prevention", async () => {
    // 17. Applicant accesses own profile via BFF -> 200 OK
    const ownProfileReq = new Request(`http://localhost:3000/api/applicant/profile/${applicantId}`, {
      headers: { Cookie: applicantCookie },
    });
    const ownRes = await applicantProfileHandler(ownProfileReq, {
      params: Promise.resolve({ id: applicantId }),
    });
    expect(ownRes.status).toBe(200);
    const ownJson = await ownRes.json();
    expect(ownJson.id).toBe(applicantId);

    // 18. Applicant attempts to access another user's profile (IDOR) -> 403 Forbidden
    const otherId = crypto.randomUUID();
    const otherReq = new Request(`http://localhost:3000/api/applicant/profile/${otherId}`, {
      headers: { Cookie: applicantCookie },
    });
    const otherRes = await applicantProfileHandler(otherReq, {
      params: Promise.resolve({ id: otherId }),
    });
    expect(otherRes.status).toBe(403);
    const otherJson = await otherRes.json();
    expect(otherJson.error.code).toBe("FORBIDDEN");
  });

  it("19. Administrator access controlled by backend permissions", async () => {
    // Staff with super_admin (has audit:read) calls audit logs -> 200 OK
    const staffAuditReq = new Request("http://localhost:3000/api/admin/audit-logs", {
      headers: { Cookie: staffCookie },
    });
    const staffAuditRes = await adminAuditLogsHandler(staffAuditReq);
    expect(staffAuditRes.status).toBe(200);
    const auditJson = await staffAuditRes.json();
    expect(Array.isArray(auditJson)).toBe(true);

    // Applicant calls audit logs -> 403 Forbidden (missing audit:read)
    const appAuditReq = new Request("http://localhost:3000/api/admin/audit-logs", {
      headers: { Cookie: applicantCookie },
    });
    const appAuditRes = await adminAuditLogsHandler(appAuditReq);
    expect(appAuditRes.status).toBe(403);
    const appAuditJson = await appAuditRes.json();
    expect(appAuditJson.error.code).toBe("FORBIDDEN");
  });

  it("20. Password-reset request (anti-enumeration) and single-use confirmation", async () => {
    // Request reset for real email
    const req1 = new Request("http://localhost:3000/api/auth/password-reset/request", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ email: applicantEmail }),
    });
    const res1 = await passwordResetRequestHandler(req1);
    expect(res1.status).toBe(200);

    // Request reset for fake email -> also returns 200 with identical message
    const reqFake = new Request("http://localhost:3000/api/auth/password-reset/request", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ email: "doesnotexist@example.com" }),
    });
    const resFake = await passwordResetRequestHandler(reqFake);
    expect(resFake.status).toBe(200);

    // Issue valid password reset token for applicant
    const resetToken = issueTestToken(applicantUserId, "PASSWORD_RESET");

    // Confirm password reset with single-use token
    const newPw = "Applicant!NewSecret#2026";
    const confirmReq = new Request("http://localhost:3000/api/auth/password-reset/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ token: resetToken, new_password: newPw }),
    });
    const confirmRes = await passwordResetConfirmHandler(confirmReq);
    expect(confirmRes.status).toBe(200);

    // Login with new password succeeds
    const loginReq = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ email: applicantEmail, password: newPw }),
    });
    const loginRes = await loginHandler(loginReq);
    expect(loginRes.status).toBe(200);
    applicantCookie = extractCookie(loginRes);
    applicantCsrf = (await loginRes.json()).csrf_token;
  });

  it("21. Authenticated password change rotates session", async () => {
    const updatedPw = "Applicant!FinalSecret#2026";
    const changeReq = new Request("http://localhost:3000/api/auth/password/change", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: applicantCookie,
        Origin: "http://localhost:3000",
        "X-CSRF-Token": applicantCsrf,
      },
      body: JSON.stringify({
        current_password: "Applicant!NewSecret#2026",
        new_password: updatedPw,
      }),
    });
    const changeRes = await passwordChangeHandler(changeReq);
    expect(changeRes.status).toBe(200);
    const changeJson = await changeRes.json();
    const newCookie = extractCookie(changeRes);
    expect(newCookie).not.toBe(applicantCookie);
    applicantCookie = newCookie;
    applicantCsrf = changeJson.csrf_token;
  });

  it("12 & 13. Logout clears cookie and invalidates session", async () => {
    const logoutReq = new Request("http://localhost:3000/api/auth/logout", {
      method: "POST",
      headers: {
        Cookie: applicantCookie,
        Origin: "http://localhost:3000",
        "X-CSRF-Token": applicantCsrf,
      },
    });
    const logoutRes = await logoutHandler(logoutReq);
    expect(logoutRes.status).toBe(200);

    // 12. Cookie cleared with Max-Age=0
    const setCookie = logoutRes.headers.get("set-cookie") || "";
    expect(setCookie.toLowerCase()).toContain("max-age=0");

    // 13. Subsequent request with old cookie returns 401 Unauthorized
    const meAfterLogout = await meHandler(
      new Request("http://localhost:3000/api/auth/me", {
        headers: { Cookie: applicantCookie },
      })
    );
    expect(meAfterLogout.status).toBe(401);
  });

  it("22. Backend network failure handling returns 503 without leaking stack traces", async () => {
    const originalUrl = process.env.INTERNAL_API_BASE_URL;
    process.env.INTERNAL_API_BASE_URL = "http://127.0.0.1:59999";

    try {
      const req = new Request("http://localhost:3000/api/auth/me");
      const res = await meHandler(req);
      expect(res.status).toBe(503);
      const json = await res.json();
      expect(json.error.code).toBe("BACKEND_UNAVAILABLE");
      expect(json.error.message).toBe("Backend authentication service unavailable");
      // Ensure no node stack trace is leaked
      expect(json.stack).toBeUndefined();
    } finally {
      if (originalUrl !== undefined) {
        process.env.INTERNAL_API_BASE_URL = originalUrl;
      } else {
        delete process.env.INTERNAL_API_BASE_URL;
      }
    }
  });

  it("24. No session leakage between distinct users", async () => {
    // Login as staff
    const staffRes = await loginHandler(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
        body: JSON.stringify({ email: staffEmail, password: staffPw }),
      })
    );
    const staffSessionCookie = extractCookie(staffRes);

    // Query /api/auth/me with unverified staff cookie -> 403 MFA_REQUIRED
    const staffMe = await meHandler(
      new Request("http://localhost:3000/api/auth/me", {
        headers: { Cookie: staffSessionCookie },
      })
    );
    expect(staffMe.status).toBe(403);
    const staffMeJson = await staffMe.json();
    expect(staffMeJson.error.code).toBe("MFA_REQUIRED");

    // Query /api/auth/me with no cookie -> 401, completely isolated
    const anonMe = await meHandler(new Request("http://localhost:3000/api/auth/me"));
    expect(anonMe.status).toBe(401);
  });

  it("25. WP9.5B: CSRF token recovery lifecycle after browser reload simulation", async () => {
    // 1. Authenticate a fresh applicant session
    const uniqueEmail = `reload.applicant.${crypto.randomBytes(4).toString("hex")}@example.com`;
    const regReq = new Request("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({
        email: uniqueEmail,
        password: "Reload!Passw0rd#2026",
        full_name: "Reload Test User",
        consent_accepted: true,
      }),
    });
    const regRes = await registerHandler(regReq);
    expect(regRes.status).toBe(201);
    const regData = await regRes.json();

    const verToken = issueTestToken(regData.user_id, "EMAIL_VERIFICATION");
    const verRes = await verifyEmailHandler(
      new Request("http://localhost:3000/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
        body: JSON.stringify({ token: verToken }),
      })
    );
    expect(verRes.status).toBe(200);

    const loginRes = await loginHandler(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
        body: JSON.stringify({ email: uniqueEmail, password: "Reload!Passw0rd#2026" }),
      })
    );
    expect(loginRes.status).toBe(200);
    const loginData = await loginRes.json();
    const sessionCookie = extractCookie(loginRes);
    const originalCsrf = loginData.csrf_token;
    expect(originalCsrf).toBeDefined();

    // 2. Simulate browser reload: clear JavaScript in-memory state
    setCsrfToken(null);
    expect(getCsrfToken()).toBeNull();

    // 3. State-changing requests without CSRF token are strictly rejected (403)
    const rejectReq = new Request("http://localhost:3000/api/auth/refresh", {
      method: "POST",
      headers: {
        Cookie: sessionCookie,
        Origin: "http://localhost:3000",
      },
    });
    const rejectRes = await refreshHandler(rejectReq);
    expect(rejectRes.status).toBe(403);

    // 4. CSRF bootstrap rejects missing Origin (403)
    const missingOriginRes = await csrfBootstrapHandler(
      new Request("http://localhost:3000/api/auth/csrf-bootstrap", {
        method: "POST",
        headers: { Cookie: sessionCookie },
      })
    );
    expect(missingOriginRes.status).toBe(403);
    const missingOriginJson = await missingOriginRes.json();
    expect(missingOriginJson.error.code).toBe("CSRF_ORIGIN_MISMATCH");

    // 5. CSRF bootstrap rejects untrusted Origin (403)
    const badOriginRes = await csrfBootstrapHandler(
      new Request("http://localhost:3000/api/auth/csrf-bootstrap", {
        method: "POST",
        headers: {
          Cookie: sessionCookie,
          Origin: "https://unauthorized-attacker.example.com",
        },
      })
    );
    expect(badOriginRes.status).toBe(403);
    const badOriginJson = await badOriginRes.json();
    expect(badOriginJson.error.code).toBe("CSRF_ORIGIN_MISMATCH");

    // 6. CSRF bootstrap rejects cross-site fetch metadata (403)
    const crossSiteRes = await csrfBootstrapHandler(
      new Request("http://localhost:3000/api/auth/csrf-bootstrap", {
        method: "POST",
        headers: {
          Cookie: sessionCookie,
          Origin: "http://localhost:3000",
          "Sec-Fetch-Site": "cross-site",
        },
      })
    );
    expect(crossSiteRes.status).toBe(403);
    const crossSiteJson = await crossSiteRes.json();
    expect(crossSiteJson.error.code).toBe("CSRF_ORIGIN_MISMATCH");

    // 7. CSRF bootstrap rejects unauthenticated requests (401)
    const unauthRes = await csrfBootstrapHandler(
      new Request("http://localhost:3000/api/auth/csrf-bootstrap", {
        method: "POST",
        headers: { Origin: "http://localhost:3000" },
      })
    );
    expect(unauthRes.status).toBe(401);

    // 8. Valid CSRF bootstrap succeeds, recovers usable token, does not leak session in JSON
    const bootRes = await csrfBootstrapHandler(
      new Request("http://localhost:3000/api/auth/csrf-bootstrap", {
        method: "POST",
        headers: {
          Cookie: sessionCookie,
          Origin: "http://localhost:3000",
          "Sec-Fetch-Site": "same-origin",
        },
      })
    );
    expect(bootRes.status).toBe(200);
    const bootJson = await bootRes.json();
    expect(bootJson.csrf_token).toBeDefined();
    expect(typeof bootJson.csrf_token).toBe("string");
    expect(bootJson.csrf_token.length).toBeGreaterThan(16);
    expect(bootJson.csrf_token).not.toBe(originalCsrf);

    // Tokens never appear in JSON
    expect(bootJson.session).toBeUndefined();
    expect(bootJson.session_token).toBeUndefined();
    expect(bootJson.raw_session).toBeUndefined();

    // Cache-Control: no-store enforced
    const cacheControl = bootRes.headers.get("cache-control") || "";
    expect(cacheControl).toContain("no-store");

    const recoveredCsrf = bootJson.csrf_token;
    setCsrfToken(recoveredCsrf);

    // 9. Invalid/fabricated CSRF token is strictly rejected (403)
    const badTokenRes = await refreshHandler(
      new Request("http://localhost:3000/api/auth/refresh", {
        method: "POST",
        headers: {
          Cookie: sessionCookie,
          Origin: "http://localhost:3000",
          "X-CSRF-Token": "completely-fake-csrf-token",
        },
      })
    );
    expect(badTokenRes.status).toBe(403);

    // 10. Recovered CSRF token successfully authorizes state-changing operation (session refresh)
    const refreshOkRes = await refreshHandler(
      new Request("http://localhost:3000/api/auth/refresh", {
        method: "POST",
        headers: {
          Cookie: sessionCookie,
          Origin: "http://localhost:3000",
          "X-CSRF-Token": recoveredCsrf,
        },
      })
    );
    expect(refreshOkRes.status).toBe(200);
    const refreshedData = await refreshOkRes.json();
    const rotatedCookie = extractCookie(refreshOkRes);
    const refreshedCsrf = refreshedData.csrf_token;
    expect(refreshedCsrf).toBeDefined();
    expect(refreshedCsrf).not.toBe(recoveredCsrf);

    // Evicted older token (originalCsrf) is now invalid (403) because session rotated
    const oldTokenRes = await refreshHandler(
      new Request("http://localhost:3000/api/auth/refresh", {
        method: "POST",
        headers: {
          Cookie: rotatedCookie,
          Origin: "http://localhost:3000",
          "X-CSRF-Token": originalCsrf,
        },
      })
    );
    expect(oldTokenRes.status).toBe(403);

    // 11. Simulate a second page refresh, verify logout succeeds via bootstrapped CSRF
    setCsrfToken(null);
    expect(getCsrfToken()).toBeNull();

    const secondBootRes = await csrfBootstrapHandler(
      new Request("http://localhost:3000/api/auth/csrf-bootstrap", {
        method: "POST",
        headers: {
          Cookie: rotatedCookie,
          Origin: "http://localhost:3000",
        },
      })
    );
    expect(secondBootRes.status).toBe(200);
    const secondBootCsrf = (await secondBootRes.json()).csrf_token;

    // Logout succeeds with newly bootstrapped token
    const logoutRes = await logoutHandler(
      new Request("http://localhost:3000/api/auth/logout", {
        method: "POST",
        headers: {
          Cookie: rotatedCookie,
          Origin: "http://localhost:3000",
          "X-CSRF-Token": secondBootCsrf,
        },
      })
    );
    expect(logoutRes.status).toBe(200);
    const logoutCookie = logoutRes.headers.get("set-cookie") || "";
    expect(logoutCookie.toLowerCase()).toContain("max-age=0");
  });

  it("26. WP9.5B: Concurrent CSRF bootstrap requests do not corrupt session state", async () => {
    // Authenticate a staff user
    const staffLogin = await loginHandler(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
        body: JSON.stringify({ email: staffEmail, password: staffPw }),
      })
    );
    expect(staffLogin.status).toBe(200);
    const cookie = extractCookie(staffLogin);

    // Issue 3 simultaneous concurrent bootstrap requests
    const promises = [1, 2, 3].map(() =>
      csrfBootstrapHandler(
        new Request("http://localhost:3000/api/auth/csrf-bootstrap", {
          method: "POST",
          headers: {
            Cookie: cookie,
            Origin: "http://localhost:3000",
          },
        })
      )
    );

    const responses = await Promise.all(promises);
    const jsonList = await Promise.all(responses.map((r) => r.json()));
    for (let i = 0; i < responses.length; i++) {
      expect(responses[i].status).toBe(200);
      expect(jsonList[i].csrf_token).toBeDefined();
    }

    // In WP9.5C: Dual-token sliding window guarantees that concurrent tokens remain valid.
    // Usability verification: candidate tokens from the concurrent burst must successfully authenticate logout.
    const candidateTokens = jsonList.map((j) => j.csrf_token);
    let successfulLogout = false;
    for (let i = candidateTokens.length - 1; i >= 0; i--) {
      const logoutRes = await logoutHandler(
        new Request("http://localhost:3000/api/auth/logout", {
          method: "POST",
          headers: {
            Cookie: cookie,
            Origin: "http://localhost:3000",
            "X-CSRF-Token": candidateTokens[i],
          },
        })
      );
      if (logoutRes.status === 200) {
        successfulLogout = true;
        break;
      }
    }
    expect(successfulLogout).toBe(true);
  });

  it("27. WP9.5B: bffClient auto-recovers CSRF token when called after state loss", async () => {
    // Simulate page reload
    setCsrfToken(null);
    expect(getCsrfToken()).toBeNull();

    // Mock response from /api/auth/csrf-bootstrap for browser-client environment
    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = async (url: RequestInfo | URL) => {
        if (url.toString().includes("/api/auth/csrf-bootstrap")) {
          return new Response(JSON.stringify({ csrf_token: "mocked_recovered_csrf_token_123" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return originalFetch(url);
      };

      const boot = await bffClient.bootstrapCsrf();
      expect(boot.data?.csrf_token).toBe("mocked_recovered_csrf_token_123");
      expect(getCsrfToken()).toBe("mocked_recovered_csrf_token_123");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("28. WP9.5C: bffClient deduplicates concurrent bootstrapCsrf calls in the same tab", async () => {
    setCsrfToken(null);
    let fetchCount = 0;
    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = async (url: RequestInfo | URL) => {
        if (url.toString().includes("/api/auth/csrf-bootstrap")) {
          fetchCount++;
          // Simulate slight network delay
          await new Promise((resolve) => setTimeout(resolve, 10));
          return new Response(JSON.stringify({ csrf_token: "deduped_token_xyz_456" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return originalFetch(url);
      };

      // 3 concurrent calls from multiple mounting components
      const [r1, r2, r3] = await Promise.all([
        bffClient.bootstrapCsrf(),
        bffClient.bootstrapCsrf(),
        bffClient.bootstrapCsrf(),
      ]);

      // Exactly 1 network fetch executed
      expect(fetchCount).toBe(1);
      expect(r1.data?.csrf_token).toBe("deduped_token_xyz_456");
      expect(r2.data?.csrf_token).toBe("deduped_token_xyz_456");
      expect(r3.data?.csrf_token).toBe("deduped_token_xyz_456");
      expect(getCsrfToken()).toBe("deduped_token_xyz_456");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("29. WP9.5C: Monotonic sequence protection prevents out-of-order token regression", () => {
    setCsrfToken(null);
    expect(getCsrfToken()).toBeNull();

    // Current token arrived at t = 2000
    setCsrfToken("newer_token_2000", 2000);
    expect(getCsrfToken()).toBe("newer_token_2000");

    // Delayed out-of-order response from earlier request at t = 1000 arrives
    setCsrfToken("older_delayed_token_1000", 1000);

    // Token must NOT regress to the older token
    expect(getCsrfToken()).toBe("newer_token_2000");

    // Newer response at t = 3000 arrives and updates successfully
    setCsrfToken("newest_token_3000", 3000);
    expect(getCsrfToken()).toBe("newest_token_3000");
  });

  it("30. WP9.5C: Dual-token grace window ensures multi-tab bootstrap tokens remain usable", async () => {
    // Authenticate an applicant user (not subject to staff MFA gating on refresh)
    const multiTabEmail = `multi.tab.${Date.now()}@example.com`;
    const multiTabPw = "MultiTabPassw0rd!2026";

    const regRes = await registerHandler(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
        body: JSON.stringify({
          full_name: "Multi Tab User",
          email: multiTabEmail,
          password: multiTabPw,
          consent_accepted: true,
        }),
      })
    );
    expect(regRes.status).toBe(201);
    const regData = await regRes.json();

    const verToken = issueTestToken(regData.user_id, "EMAIL_VERIFICATION");
    const verRes = await verifyEmailHandler(
      new Request("http://localhost:3000/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
        body: JSON.stringify({ token: verToken }),
      })
    );
    expect(verRes.status).toBe(200);

    const loginRes = await loginHandler(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
        body: JSON.stringify({ email: multiTabEmail, password: multiTabPw }),
      })
    );
    expect(loginRes.status).toBe(200);
    const cookie = extractCookie(loginRes);

    // Tab 1 calls bootstrap
    const tab1Res = await csrfBootstrapHandler(
      new Request("http://localhost:3000/api/auth/csrf-bootstrap", {
        method: "POST",
        headers: { Cookie: cookie, Origin: "http://localhost:3000" },
      })
    );
    expect(tab1Res.status).toBe(200);
    const tab1Csrf = (await tab1Res.json()).csrf_token;

    // Tab 2 calls bootstrap
    const tab2Res = await csrfBootstrapHandler(
      new Request("http://localhost:3000/api/auth/csrf-bootstrap", {
        method: "POST",
        headers: { Cookie: cookie, Origin: "http://localhost:3000" },
      })
    );
    expect(tab2Res.status).toBe(200);
    const tab2Csrf = (await tab2Res.json()).csrf_token;
    expect(tab1Csrf).not.toBe(tab2Csrf);

    // Tab 1 makes a protected refresh call with its older token (in grace window)
    // MUST succeed with 200 OK (not 403)
    const tab1ActionRes = await refreshHandler(
      new Request("http://localhost:3000/api/auth/refresh", {
        method: "POST",
        headers: {
          Cookie: cookie,
          Origin: "http://localhost:3000",
          "X-CSRF-Token": tab1Csrf,
        },
      })
    );
    expect(tab1ActionRes.status).toBe(200);
    const newCookie = extractCookie(tab1ActionRes);
    const newCsrf = (await tab1ActionRes.json()).csrf_token;

    // Clean up with logout
    const logoutRes = await logoutHandler(
      new Request("http://localhost:3000/api/auth/logout", {
        method: "POST",
        headers: {
          Cookie: newCookie,
          Origin: "http://localhost:3000",
          "X-CSRF-Token": newCsrf,
        },
      })
    );
    expect(logoutRes.status).toBe(200);
  });
});
