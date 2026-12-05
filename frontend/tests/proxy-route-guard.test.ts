import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { buildContentSecurityPolicy, config, isGatedPath, proxy, SESSION_COOKIE_NAME } from "@/proxy";

function request(path: string, cookie?: string): NextRequest {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  return new NextRequest(`http://localhost:3000${path}`, { headers });
}

describe("proxy route gate (WP14B SEC-06)", () => {
  it("guards only the portal and admin surfaces", () => {
    // Gate entries come first and carry no prefetch exclusion (HM-036 kept them intact).
    expect(config.matcher.slice(0, 2)).toEqual(["/portal/:path*", "/admin/:path*"]);
    expect(isGatedPath("/portal")).toBe(true);
    expect(isGatedPath("/admin/cases/1")).toBe(true);
    expect(isGatedPath("/portaled")).toBe(false);
    expect(isGatedPath("/about")).toBe(false);
  });

  it("does not redirect public pages", () => {
    const res = proxy(request("/about"));
    expect(res.headers.get("location")).toBeNull();
  });

  it.each(["/portal", "/portal/dashboard", "/admin", "/admin/dashboard?tab=jobs"])(
    "redirects unauthenticated requests for %s to /login with a return path",
    (path) => {
      const res = proxy(request(path));
      expect(res.status).toBe(307);
      const location = new URL(res.headers.get("location") as string);
      expect(location.pathname).toBe("/login");
      expect(location.searchParams.get("redirect")).toBe(path);
    },
  );

  it("lets requests carrying a session cookie through (authorization stays server-side)", () => {
    const res = proxy(request("/portal/dashboard", `${SESSION_COOKIE_NAME}=opaque-token`));
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("treats an empty session cookie as unauthenticated", () => {
    const res = proxy(request("/admin", `${SESSION_COOKIE_NAME}=`));
    expect(res.status).toBe(307);
  });
});

describe("Content-Security-Policy (HM-036)", () => {
  it("sets a fresh nonce-based policy on every page response", () => {
    const a = proxy(request("/")).headers.get("content-security-policy") as string;
    const b = proxy(request("/")).headers.get("content-security-policy") as string;
    expect(a).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]{20,}' 'strict-dynamic'/);
    expect(a).not.toEqual(b);
  });

  it("is strict about framing, plugins, base and form targets", () => {
    const csp = buildContentSecurityPolicy("abc", false);
    for (const directive of [
      "default-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "connect-src 'self'",
    ]) {
      expect(csp).toContain(directive);
    }
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).not.toContain("*");
  });

  it("allows eval only for the development overlay", () => {
    expect(buildContentSecurityPolicy("abc", true)).toContain("'unsafe-eval'");
  });

  it("passes the nonce to rendering through the request headers", () => {
    const res = proxy(request("/contact"));
    const csp = res.headers.get("content-security-policy") as string;
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(res.headers.get("x-middleware-request-x-nonce")).toBe(nonce);
  });
});
