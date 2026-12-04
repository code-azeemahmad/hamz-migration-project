/**
 * Post-login redirect sanitisation (WP14B SEC-03 / DEF-WP14A-03).
 *
 * The `?redirect=` query parameter is attacker-controllable. Only same-origin, relative
 * application paths under an explicit allow-list may be used; everything else falls back
 * to a safe default. This prevents open redirects such as
 * `/login?redirect=https://evil.example` or protocol-relative `//evil.example`.
 */

export const ALLOWED_REDIRECT_PREFIXES = ["/portal", "/admin", "/book-consultation"] as const;

const MAX_REDIRECT_LENGTH = 2048;
const INTERNAL_BASE = "https://hamz.internal.invalid";

function matchesAllowedPrefix(pathname: string): boolean {
  return ALLOWED_REDIRECT_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function getSafeRedirectPath(raw: string | null | undefined, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const candidate = raw.trim();
  if (!candidate || candidate.length > MAX_REDIRECT_LENGTH) return fallback;

  // Must be a single-slash relative path; reject protocol-relative and backslash tricks.
  if (!candidate.startsWith("/") || candidate.startsWith("//")) return fallback;
  if (candidate.includes("\\")) return fallback;
  // Reject control characters (CR/LF/TAB etc.), which browsers may strip to form `//`.
  if (/[\u0000-\u001f\u007f]/.test(candidate)) return fallback;

  let resolved: URL;
  try {
    resolved = new URL(candidate, INTERNAL_BASE);
  } catch {
    return fallback;
  }
  if (resolved.origin !== INTERNAL_BASE) return fallback;
  if (!matchesAllowedPrefix(resolved.pathname)) return fallback;

  return `${resolved.pathname}${resolved.search}${resolved.hash}`;
}
