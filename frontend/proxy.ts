import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Optimistic route gate for authenticated surfaces (WP14B SEC-06 / DEF-WP14A-05).
 *
 * Redirects visitors without a session cookie away from the applicant portal and the
 * staff console before any page shell is rendered. This is deliberately an *optimistic*
 * check (per Next.js guidance, Proxy must not be the full authorization solution):
 * the cookie is opaque and is validated, together with role/ownership/assignment checks,
 * by FastAPI on every BFF data request. A forged cookie therefore yields no data.
 */
export const SESSION_COOKIE_NAME = "hamz_session";

export function proxy(request: NextRequest) {
  const session = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (session) {
    return NextResponse.next();
  }

  const loginUrl = new URL("/login", request.url);
  const returnTo = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  loginUrl.searchParams.set("redirect", returnTo);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/portal/:path*", "/admin/:path*"],
};
