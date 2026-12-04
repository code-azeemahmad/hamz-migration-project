import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { config, proxy, SESSION_COOKIE_NAME } from "@/proxy";

function request(path: string, cookie?: string): NextRequest {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  return new NextRequest(`http://localhost:3000${path}`, { headers });
}

describe("proxy route gate (WP14B SEC-06)", () => {
  it("guards only the portal and admin surfaces", () => {
    expect(config.matcher).toEqual(["/portal/:path*", "/admin/:path*"]);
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
