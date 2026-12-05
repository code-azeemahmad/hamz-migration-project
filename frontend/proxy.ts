import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Next.js Proxy: per-request Content-Security-Policy (HM-036) and the optimistic route gate
 * for authenticated surfaces (WP14B SEC-06 / DEF-WP14A-05).
 *
 * Route gate: redirects visitors without a session cookie away from the applicant portal and
 * the staff console before any page shell is rendered. This is deliberately an *optimistic*
 * check (per Next.js guidance, Proxy must not be the full authorization solution): the cookie
 * is opaque and is validated, together with role/ownership/assignment checks, by FastAPI on
 * every BFF data request. A forged cookie therefore yields no data.
 *
 * CSP: scripts run only with this request's nonce ('strict-dynamic' lets Next's own loader
 * scripts load their chunks). Pages are dynamically rendered (app/layout.tsx) so Next can
 * stamp the nonce on its inline scripts. Styles allow 'unsafe-inline' because React/next/image
 * emit style attributes, which nonces cannot cover; script injection remains blocked.
 */
export const SESSION_COOKIE_NAME = "hamz_session";

const GATED_PREFIXES = ["/portal", "/admin"];

export function isGatedPath(pathname: string): boolean {
  return GATED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function buildContentSecurityPolicy(nonce: string, isDev: boolean): string {
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src 'self'${isDev ? " ws:" : ""}`,
    "media-src 'self'",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
    "manifest-src 'self'",
  ];
  return directives.join("; ");
}

function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (isGatedPath(pathname) && !request.cookies.get(SESSION_COOKIE_NAME)?.value) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  const nonce = newNonce();
  const csp = buildContentSecurityPolicy(nonce, process.env.NODE_ENV === "development");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    // The route gate always runs on gated surfaces, prefetches included.
    "/portal/:path*",
    "/admin/:path*",
    {
      // Every page, but not BFF JSON routes, build assets, optimised images or the favicon.
      source: "/((?!api|_next/static|_next/image|favicon.ico|images/).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
