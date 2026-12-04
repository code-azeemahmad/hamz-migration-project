import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/utilities/contrast";

const css = readFileSync(path.resolve(__dirname, "../styles/tokens.css"), "utf8");
const tokens = Object.fromEntries(
  [...css.matchAll(/--(hm-[a-z0-9-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2]])
);
const t = (name: string) => {
  const value = tokens[name];
  if (!value) throw new Error(`token --${name} missing from styles/tokens.css`);
  return value;
};

describe("contrastRatio", () => {
  it("matches the WCAG reference values", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });
});

describe("design tokens meet WCAG 2.2 AA", () => {
  const surfaces = ["hm-bg-surface", "hm-bg-canvas", "hm-bg-subtle", "hm-sage"];

  // Text that may appear at body size on any light surface: 4.5:1.
  it.each(["hm-ink-primary", "hm-ink-body", "hm-ink-secondary", "hm-ink-muted", "hm-gold-deep", "hm-primary"])(
    "%s on every light surface is at least 4.5:1",
    (fg) => {
      for (const bg of surfaces) expect(contrastRatio(t(fg), t(bg))).toBeGreaterThanOrEqual(4.5);
    }
  );

  it.each(["success", "warning", "danger", "info"])("%s text on its own fill and on white is at least 4.5:1", (tone) => {
    expect(contrastRatio(t(`hm-${tone}-fg`), t(`hm-${tone}-bg`))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t(`hm-${tone}-fg`), "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });

  it("text on dark green surfaces is at least 4.5:1", () => {
    for (const bg of ["hm-primary", "hm-primary-hover"]) {
      expect(contrastRatio("#ffffff", t(bg))).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t("hm-ink-on-dark"), t(bg))).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t("hm-gold-soft"), t(bg))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("buttons: white on primary and danger, primary-hover on gold-soft", () => {
    expect(contrastRatio("#ffffff", t("hm-danger-fg"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#ffffff", t("hm-danger-hover"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t("hm-primary-hover"), t("hm-gold-soft"))).toBeGreaterThanOrEqual(4.5);
  });

  it("form control borders and focus rings are at least 3:1 (WCAG 1.4.11)", () => {
    expect(contrastRatio(t("hm-border-strong"), "#ffffff")).toBeGreaterThanOrEqual(3);
    for (const bg of surfaces) expect(contrastRatio(t("hm-focus"), t(bg))).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(t("hm-focus-on-dark"), t("hm-primary"))).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(t("hm-focus-on-dark"), t("hm-primary-hover"))).toBeGreaterThanOrEqual(3);
  });
});
