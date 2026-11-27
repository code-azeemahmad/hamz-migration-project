import { describe, expect, it } from "vitest";
import { formatDualTimezoneInstant } from "@/lib/utilities/timezone";

describe("formatDualTimezoneInstant", () => {
  it("computes AEDT during Melbourne summer (December) and +1d rollover from evening PKT", () => {
    // 2026-12-14 16:00Z = 9:00 PM PKT (Dec 14) = 3:00 AM AEDT (Dec 15)
    const result = formatDualTimezoneInstant(
      new Date("2026-12-14T16:00:00Z")
    );
    expect(result.karachiZone).toBe("PKT");
    expect(result.melbourneZone).toBe("AEDT");
    expect(result.dayShiftLabel).toBe("+1d");
  });

  it("computes AEST during Melbourne winter (June)", () => {
    // 2026-06-14 06:30Z = 11:30 AM PKT (Jun 14) = 4:30 PM AEST (Jun 14)
    const result = formatDualTimezoneInstant(
      new Date("2026-06-14T06:30:00Z")
    );
    expect(result.melbourneZone).toBe("AEST");
    expect(result.dayShiftLabel).toBe("Same day");
  });
});
