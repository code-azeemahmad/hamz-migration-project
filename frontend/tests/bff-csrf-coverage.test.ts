// Phase 7 (HM-035 / SEC-10): every state-changing BFF route must go through the Origin
// check in lib/server/backend-proxy.ts. A handler that bypasses proxyBackendRequest or
// disables the check fails this suite.
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isAllowedOrigin } from "@/lib/server/backend-proxy";

const API_DIR = path.join(__dirname, "..", "app", "api");
const MUTATING = /export\s+async\s+function\s+(POST|PUT|PATCH|DELETE)\b/;

function routeFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(full);
    return entry.name === "route.ts" ? [full] : [];
  });
}

describe("BFF state-changing routes", () => {
  const files = routeFiles(API_DIR).filter((f) => MUTATING.test(fs.readFileSync(f, "utf8")));

  it("finds the mutating route handlers", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it.each(files.map((f) => [path.relative(API_DIR, f), f]))(
    "%s is origin-checked by proxyBackendRequest",
    (_rel, file) => {
      const src = fs.readFileSync(file, "utf8");
      expect(src).toContain("proxyBackendRequest");
      expect(src).not.toMatch(/checkOrigin\s*:\s*false/);
    }
  );
});

function req(headers: Record<string, string>): Request {
  return new Request("http://localhost/api/x", { method: "POST", headers });
}

describe("isAllowedOrigin", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects foreign origins and cross-site fetch metadata", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.example.com.au");
    expect(isAllowedOrigin(req({ origin: "https://evil.example" }))).toBe(false);
    expect(
      isAllowedOrigin(
        req({ origin: "https://www.example.com.au", "sec-fetch-site": "cross-site" })
      )
    ).toBe(false);
    expect(isAllowedOrigin(req({}), true)).toBe(false);
  });

  it("accepts the configured site origin", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.example.com.au");
    expect(isAllowedOrigin(req({ origin: "https://www.example.com.au" }))).toBe(true);
  });

  it("does not trust loopback origins in production builds", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.example.com.au");
    expect(isAllowedOrigin(req({ origin: "http://localhost:3000" }))).toBe(false);
    expect(isAllowedOrigin(req({ origin: "http://127.0.0.1:3000" }))).toBe(false);
  });

  it("still trusts loopback origins in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.example.com.au");
    expect(isAllowedOrigin(req({ origin: "http://localhost:3000" }))).toBe(true);
  });
});

describe("proxyBackendRequest body limit (WP7.5)", () => {
  it("rejects an oversized multipart upload before reading it", async () => {
    const { proxyBackendRequest, MAX_PROXY_BODY_BYTES } = await import("@/lib/server/backend-proxy");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const request = new Request("http://localhost:3000/api/applicant/documents/upload", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "content-type": "multipart/form-data; boundary=x",
        "content-length": String(MAX_PROXY_BODY_BYTES + 1),
      },
    });
    const res = await proxyBackendRequest(request, {
      endpoint: "/api/v1/applicant/documents/upload",
      isMultipart: true,
    });
    expect(res.status).toBe(413);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
