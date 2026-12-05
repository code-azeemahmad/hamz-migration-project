import { describe, expect, it } from "vitest";
import {
  MELBOURNE_TZ,
  PAKISTAN_TZ,
  clockLabel,
  defaultBookingTimezone,
  describeSlot,
  detectedFromDevice,
  firstAvailable,
  groupByPartOfDay,
  otherSide,
  partOfDay,
  suitsBoth,
  summariseDays,
  unsocialAt,
  upcomingDayKeys,
} from "@/lib/utilities/booking-times";

// December: Melbourne is on AEDT (UTC+11), Pakistan on PKT (UTC+5): 6 hours apart.
// June: Melbourne is on AEST (UTC+10): 5 hours apart.

describe("defaultBookingTimezone", () => {
  it("starts Pakistan visitors in Pakistan time and everyone else in Melbourne time", () => {
    expect(defaultBookingTimezone("Asia/Karachi")).toBe(PAKISTAN_TZ);
    expect(defaultBookingTimezone("Australia/Perth")).toBe(MELBOURNE_TZ);
    expect(defaultBookingTimezone("Australia/Melbourne")).toBe(MELBOURNE_TZ);
    expect(defaultBookingTimezone("Europe/London")).toBe(MELBOURNE_TZ);
    expect(detectedFromDevice("Australia/Sydney")).toBe(true);
    expect(detectedFromDevice("Europe/London")).toBe(false);
  });
});

describe("otherSide", () => {
  it("shows 10 am Melbourne as 4 am in Pakistan, early morning (AEDT)", () => {
    const iso = "2026-12-06T23:00:00Z"; // 10:00 AEDT on 7 Dec = 04:00 PKT on 7 Dec
    expect(clockLabel(iso, MELBOURNE_TZ)).toBe("10:00 am");
    expect(otherSide(iso, MELBOURNE_TZ)).toEqual({
      place: "Pakistan",
      clock: "4:00 am",
      dayShift: "same day",
      unsocial: "early morning",
    });
  });

  it("knows when Pakistan is still on the previous day", () => {
    const iso = "2026-12-06T14:00:00Z"; // 01:00 AEDT on 7 Dec = 19:00 PKT on 6 Dec
    expect(otherSide(iso, MELBOURNE_TZ)).toMatchObject({ clock: "7:00 pm", dayShift: "previous day", unsocial: null });
  });

  it("knows when Melbourne is already on the next day", () => {
    const iso = "2026-12-06T16:00:00Z"; // 21:00 PKT on 6 Dec = 03:00 AEDT on 7 Dec
    expect(otherSide(iso, PAKISTAN_TZ)).toMatchObject({
      place: "Melbourne",
      clock: "3:00 am",
      dayShift: "next day",
      unsocial: "night",
    });
  });

  it("follows Melbourne daylight saving (AEST in June)", () => {
    const iso = "2026-06-14T23:00:00Z"; // 09:00 AEST = 04:00 PKT
    expect(otherSide(iso, MELBOURNE_TZ).clock).toBe("4:00 am");
  });
});

describe("comfortable hours", () => {
  it("bands the clock at its exact limits", () => {
    expect(unsocialAt(0)).toBe("night");
    expect(unsocialAt(3 * 60 + 59)).toBe("night");
    expect(unsocialAt(4 * 60)).toBe("early morning");
    expect(unsocialAt(7 * 60 + 59)).toBe("early morning");
    expect(unsocialAt(8 * 60)).toBeNull();
    expect(unsocialAt(20 * 60 + 59)).toBeNull();
    expect(unsocialAt(21 * 60)).toBe("late evening");
  });

  it("suits both only when both clocks are between 8 am and 9 pm", () => {
    expect(suitsBoth("2026-12-07T04:00:00Z")).toBe(true); // 15:00 AEDT, 09:00 PKT
    expect(suitsBoth("2026-12-06T23:00:00Z")).toBe(false); // 10:00 AEDT, 04:00 PKT
    expect(suitsBoth("2026-12-07T10:00:00Z")).toBe(false); // 21:00 AEDT, 15:00 PKT
  });

  it("describes a time with both clocks and the warning", () => {
    expect(describeSlot("2026-12-06T23:00:00Z", MELBOURNE_TZ)).toBe(
      "10:00 am Melbourne time, 4:00 am in Pakistan, early morning in Pakistan"
    );
  });
});

describe("grouping and days", () => {
  const slots = [
    { starts_at: "2026-12-07T04:00:00Z" }, // 15:00 AEDT 7 Dec, 09:00 PKT 7 Dec
    { starts_at: "2026-12-06T23:00:00Z" }, // 10:00 AEDT 7 Dec, 04:00 PKT 7 Dec
    { starts_at: "2026-12-07T07:00:00Z" }, // 18:00 AEDT 7 Dec, 12:00 PKT 7 Dec
    { starts_at: "2026-12-06T14:00:00Z" }, // 01:00 AEDT 7 Dec, 19:00 PKT 6 Dec
  ];

  it("splits a day into morning, afternoon and evening in the display zone", () => {
    expect(partOfDay(slots[1].starts_at, MELBOURNE_TZ)).toBe("Morning");
    expect(partOfDay(slots[0].starts_at, MELBOURNE_TZ)).toBe("Afternoon");
    expect(partOfDay(slots[2].starts_at, MELBOURNE_TZ)).toBe("Evening");
    expect(groupByPartOfDay(slots, MELBOURNE_TZ).map(([part, list]) => [part, list.length])).toEqual([
      ["Morning", 2],
      ["Afternoon", 1],
      ["Evening", 1],
    ]);
  });

  it("counts times per calendar day in the display zone", () => {
    const keys = ["2026-12-06", "2026-12-07", "2026-12-08"];
    expect(summariseDays(slots, MELBOURNE_TZ, keys).map((d) => d.count)).toEqual([0, 4, 0]);
    expect(summariseDays(slots, PAKISTAN_TZ, keys).map((d) => d.count)).toEqual([1, 3, 0]);
    expect(summariseDays(slots, MELBOURNE_TZ, keys)[1]).toMatchObject({
      label: "Monday 7 December",
      weekday: "Mon",
      day: "7 Dec",
    });
  });

  it("lists the next days from tomorrow in the display zone, and finds the earliest time", () => {
    // 2026-12-05 20:00Z is already 6 Dec in Melbourne but still 6 Dec 01:00 in Pakistan.
    const now = new Date("2026-12-05T20:00:00Z");
    expect(upcomingDayKeys(now, MELBOURNE_TZ, 3)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09"]);
    expect(upcomingDayKeys(now, PAKISTAN_TZ, 2)).toEqual(["2026-12-07", "2026-12-08"]);
    expect(firstAvailable(slots)?.starts_at).toBe("2026-12-06T14:00:00Z");
    expect(firstAvailable([])).toBeNull();
  });
});
