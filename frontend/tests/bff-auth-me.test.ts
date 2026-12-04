import { afterEach, describe, expect, it, vi } from "vitest";
import { bffClient, normalizeMe } from "@/lib/bff-client";

// Mirrors FastAPI AuthMeResponse exactly. If the backend contract changes, this must too.
const RAW_ME = {
  user_id: "11111111-1111-4111-8111-111111111111",
  email: "synthetic.applicant@example.invalid",
  full_name: "Synthetic Applicant",
  roles: ["applicant"],
  permissions: ["case:read", "message:read", "message:send"],
  applicant_id: "22222222-2222-4222-8222-222222222222",
  mfa_enabled: false,
  mfa_verified: true,
};

afterEach(() => vi.unstubAllGlobals());

describe("normalizeMe", () => {
  it("maps the backend's flat /auth/me payload to the auth context shape", () => {
    const me = normalizeMe(RAW_ME);
    expect(me.user).toEqual({
      id: RAW_ME.user_id,
      email: RAW_ME.email,
      full_name: RAW_ME.full_name,
    });
    expect(me.roles).toEqual(["applicant"]);
    expect(me.permissions).toContain("message:send");
    expect(me.session.mfa_verified).toBe(true);
  });

  it("is used by bffClient.getMe so a signed-in applicant counts as authenticated", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(RAW_ME), { status: 200 }))
    );
    const res = await bffClient.getMe();
    expect(res.error).toBeNull();
    expect(res.data?.user.id).toBe(RAW_ME.user_id);
    expect(res.data?.session.mfa_verified).toBe(true);
  });

  it("passes errors through unchanged", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { code: "MFA_REQUIRED", message: "MFA required" } }), {
            status: 401,
          })
      )
    );
    const res = await bffClient.getMe();
    expect(res.data).toBeNull();
    expect(res.error?.error).toBe("MFA_REQUIRED");
  });
});
