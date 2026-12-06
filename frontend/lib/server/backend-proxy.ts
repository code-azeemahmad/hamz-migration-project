import { NextResponse } from "next/server";

export interface ProxyOptions {
  endpoint: string;
  method?: string;
  body?: unknown;
  checkOrigin?: boolean;
  requireOrigin?: boolean;
  isDownload?: boolean;
  isMultipart?: boolean;
}

/** 25 MiB document limit plus multipart overhead; mirrors deploy/caddy request_body. */
export const MAX_PROXY_BODY_BYTES = 26 * 1000 * 1000;

/**
 * Returns the internal backend base URL.
 * Server-side only; falls back to localhost:8000 for local development.
 */
export function getBackendBaseUrl(): string {
  return (
    process.env.INTERNAL_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    "http://localhost:8000"
  );
}

/**
 * Validates request Origin against allowed site URLs for CSRF protection.
 */
export function isAllowedOrigin(req: Request, requireOrigin = false): boolean {
  const origin = req.headers.get("origin");
  if (!origin) {
    if (requireOrigin) {
      return false;
    }
    // If no Origin header (e.g., same-origin GET or non-browser), check Sec-Fetch-Site or allow
    const secFetchSite = req.headers.get("sec-fetch-site");
    if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
      return false;
    }
    return true;
  }

  // Reject cross-site fetch metadata even if Origin is provided
  const secFetchSite = req.headers.get("sec-fetch-site");
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return false;
  }

  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  // Server-only, read at runtime (not inlined at build): extra trusted origins, comma-separated.
  const extraOrigins = (process.env.BFF_ALLOWED_ORIGINS || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  // Loopback dev origins are trusted only outside production builds (SEC-10, Phase 7).
  const devOrigins =
    process.env.NODE_ENV === "production" ? [] : ["http://localhost:3000", "http://127.0.0.1:3000"];
  const allowed = [configuredSiteUrl.replace(/\/$/, ""), ...devOrigins, ...extraOrigins];

  try {
    const originUrl = new URL(origin).origin;
    return allowed.some((a) => {
      try {
        return new URL(a).origin === originUrl;
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

/**
 * Proxies a request from Next.js BFF to the FastAPI backend.
 * - Extracts and forwards HttpOnly session cookie (hamz_session).
 * - Extracts and forwards X-CSRF-Token and client IP headers.
 * - Passes cache: "no-store" to prevent any caching of auth/personal data.
 * - Forwards Set-Cookie response headers from FastAPI back to the browser.
 * - Handles connection errors gracefully without leaking stack traces.
 */
export async function proxyBackendRequest(
  req: Request,
  options: ProxyOptions
): Promise<NextResponse> {
  const method = (options.method || req.method || "GET").toUpperCase();

  // Validate Origin on state-changing requests or when explicit origin check is required
  if (
    options.checkOrigin !== false &&
    (options.requireOrigin || ["POST", "PUT", "PATCH", "DELETE"].includes(method))
  ) {
    if (!isAllowedOrigin(req, options.requireOrigin)) {
      return NextResponse.json(
        { error: { code: "CSRF_ORIGIN_MISMATCH", message: "CSRF check failed: untrusted origin" } },
        { status: 403 }
      );
    }
  }

  const backendUrl = `${getBackendBaseUrl()}${options.endpoint}`;

  // Build headers to send to FastAPI
  const headers = new Headers();
  headers.set("Accept", options.isDownload ? "*/*" : "application/json");

  // Forward Origin
  const incomingOrigin = req.headers.get("origin");
  if (incomingOrigin) {
    headers.set("Origin", incomingOrigin);
  }

  // Forward Sec-Fetch-Site
  const incomingSecFetchSite = req.headers.get("sec-fetch-site");
  if (incomingSecFetchSite) {
    headers.set("Sec-Fetch-Site", incomingSecFetchSite);
  }

  // Forward Cookie (hamz_session)
  const incomingCookie = req.headers.get("cookie");
  if (incomingCookie) {
    headers.set("Cookie", incomingCookie);
  }

  // Forward X-CSRF-Token
  const incomingCsrf = req.headers.get("x-csrf-token");
  if (incomingCsrf) {
    headers.set("X-CSRF-Token", incomingCsrf);
  }

  // Forward Client IP
  const clientIp =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "127.0.0.1";
  headers.set("X-Forwarded-For", clientIp);

  let requestBody: BodyInit | undefined;
  const incomingContentType = req.headers.get("content-type") || "";

  if (options.isMultipart || incomingContentType.includes("multipart/form-data")) {
    // WP7.5: refuse oversized bodies before buffering them in memory (Caddy caps them too).
    const declared = Number(req.headers.get("content-length") ?? "0");
    if (declared > MAX_PROXY_BODY_BYTES) {
      return NextResponse.json(
        { error: { code: "FILE_TOO_LARGE", message: "The file is larger than 25 MB." } },
        { status: 413 }
      );
    }
    headers.set("Content-Type", incomingContentType);
    try {
      requestBody = await req.arrayBuffer();
    } catch {
      // Body may be empty
    }
  } else if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    requestBody = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
  } else if (["POST", "PUT", "PATCH"].includes(method)) {
    try {
      const text = await req.text();
      if (text) {
        headers.set("Content-Type", "application/json");
        requestBody = text;
      }
    } catch {
      // Body may already have been read or empty
    }
  }

  try {
    const backendRes = await fetch(backendUrl, {
      method,
      headers,
      body: requestBody,
      cache: "no-store",
    });

    const status = backendRes.status;

    // Handle binary download responses
    const disposition = backendRes.headers.get("content-disposition");
    if (options.isDownload || (disposition && disposition.includes("attachment"))) {
      const downloadHeaders = new Headers();
      if (disposition) downloadHeaders.set("Content-Disposition", disposition);
      const ct = backendRes.headers.get("content-type");
      if (ct) downloadHeaders.set("Content-Type", ct);
      const cl = backendRes.headers.get("content-length");
      if (cl) downloadHeaders.set("Content-Length", cl);

      downloadHeaders.set("X-Content-Type-Options", "nosniff");
      downloadHeaders.set("Cache-Control", "no-store, no-cache, must-revalidate");
      downloadHeaders.set("Pragma", "no-cache");

      return new Response(backendRes.body, {
        status,
        headers: downloadHeaders,
      }) as unknown as NextResponse;
    }

    // 204 No Content (e.g. DELETE) must not carry a body: NextResponse.json would throw.
    if (status === 204) {
      return new NextResponse(null, {
        status,
        headers: { "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate" },
      });
    }

    let data: unknown;
    const contentType = backendRes.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      data = await backendRes.json();
    } else {
      const text = await backendRes.text();
      data = { detail: text || backendRes.statusText };
    }

    const nextRes = NextResponse.json(data, { status });

    // Set Cache-Control: no-store
    nextRes.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    nextRes.headers.set("Pragma", "no-cache");
    nextRes.headers.set("Expires", "0");

    // Forward rate-limit hints (HM-031) so clients can back off.
    const retryAfter = backendRes.headers.get("retry-after");
    if (retryAfter) nextRes.headers.set("Retry-After", retryAfter);

    // Forward Set-Cookie headers from FastAPI
    // Modern fetch provides getSetCookie(), fallback to get("set-cookie")
    if (typeof backendRes.headers.getSetCookie === "function") {
      const cookies = backendRes.headers.getSetCookie();
      for (const cookie of cookies) {
        nextRes.headers.append("Set-Cookie", cookie);
      }
    } else {
      const setCookie = backendRes.headers.get("set-cookie");
      if (setCookie) {
        nextRes.headers.set("Set-Cookie", setCookie);
      }
    }

    return nextRes;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    // Avoid leaking internal network topologies or secrets
    return NextResponse.json(
      {
        error: { code: "BACKEND_UNAVAILABLE", message: "Backend authentication service unavailable" },
        network_hint: process.env.NODE_ENV === "development" ? message : undefined,
      },
      { status: 503 }
    );
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Rejects non-UUID path segments before they are interpolated into a backend URL. */
export function invalidIdResponse(id: string): NextResponse | null {
  if (UUID_RE.test(id)) return null;
  return NextResponse.json(
    { error: { code: "INVALID_ID", message: "Invalid identifier." } },
    { status: 400 }
  );
}
