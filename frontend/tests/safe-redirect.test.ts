import { describe, expect, it } from "vitest";
import { getSafeRedirectPath } from "@/lib/utilities/safe-redirect";

const FALLBACK = "/portal/dashboard";

describe("getSafeRedirectPath (WP14B SEC-03 open-redirect protection)", () => {
  it.each([
    ["/portal", "/portal"],
    ["/portal/dashboard", "/portal/dashboard"],
    ["/admin", "/admin"],
    ["/admin/dashboard?tab=cases#top", "/admin/dashboard?tab=cases#top"],
    ["/book-consultation", "/book-consultation"],
  ])("allows internal path %s", (input, expected) => {
    expect(getSafeRedirectPath(input, FALLBACK)).toBe(expected);
  });

  it.each([
    null,
    undefined,
    "",
    "   ",
    "https://evil.example",
    "http://evil.example/portal",
    "//evil.example",
    "//evil.example/portal",
    "/\\evil.example",
    "\\\\evil.example",
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "/\t/evil.example",
    "/\n/evil.example",
    "portal",
    "/login",
    "/portalevil",
    "/api/auth/logout",
    "/" + "a".repeat(3000),
  ])("rejects unsafe or non-allow-listed value %s", (input) => {
    expect(getSafeRedirectPath(input as string | null | undefined, FALLBACK)).toBe(FALLBACK);
  });

  it("normalises dot segments and still enforces the allow-list", () => {
    expect(getSafeRedirectPath("/portal/../admin", FALLBACK)).toBe("/admin");
    expect(getSafeRedirectPath("/portal/../../login", FALLBACK)).toBe(FALLBACK);
  });
});
