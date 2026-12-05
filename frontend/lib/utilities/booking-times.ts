/*
 * Booking time rules shared by the public booking page and the portal booking form
 * (HM-034). Pure functions: no React, no browser storage.
 *
 * Every time is an absolute instant (ISO string from the API). It is shown in the
 * visitor's chosen zone, with the other office's clock alongside, so a Melbourne time
 * that falls at 4 am in Pakistan is never offered without saying so.
 */

import type { BookingTimezone } from "@/lib/utilities/booking-handoff";

export const PAKISTAN_TZ: BookingTimezone = "Asia/Karachi";
export const MELBOURNE_TZ: BookingTimezone = "Australia/Melbourne";

/*
 * Comfortable hours (local time, minutes after midnight). A technical default, adjustable;
 * recorded in docs/08 and the ODR-009 addendum.
 *   night          00:00-03:59
 *   early morning  04:00-07:59
 *   comfortable    08:00-20:59
 *   late evening   21:00-23:59
 */
export const COMFORTABLE_START = 8 * 60;
export const COMFORTABLE_END = 21 * 60;
const EARLY_MORNING_START = 4 * 60;

export type Unsocial = "early morning" | "late evening" | "night";
export type PartOfDay = "Morning" | "Afternoon" | "Evening";
export const PARTS_OF_DAY: PartOfDay[] = ["Morning", "Afternoon", "Evening"];

/** Where the page starts: the visitor's own clock when it is one we show, else Melbourne. */
export function defaultBookingTimezone(browserTz: string): BookingTimezone {
  if (browserTz === PAKISTAN_TZ) return PAKISTAN_TZ;
  return MELBOURNE_TZ;
}

/** True when the device's zone decided the starting clock (for the "because…" note). */
export function detectedFromDevice(browserTz: string): boolean {
  return browserTz === PAKISTAN_TZ || browserTz.startsWith("Australia/");
}

export function placeName(tz: BookingTimezone): "Pakistan" | "Melbourne" {
  return tz === PAKISTAN_TZ ? "Pakistan" : "Melbourne";
}

export function otherZone(tz: BookingTimezone): BookingTimezone {
  return tz === PAKISTAN_TZ ? MELBOURNE_TZ : PAKISTAN_TZ;
}

/** Calendar day of an instant in a zone, as YYYY-MM-DD (en-CA formats that way). */
export function dayKey(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

/** Minutes after local midnight in a zone. */
export function localMinutes(iso: string, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

/** "10:00 am" */
export function clockLabel(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-AU", { timeZone, hour: "numeric", minute: "2-digit", hour12: true })
    .format(new Date(iso))
    .replace(/ | /g, " ");
}

/** "Monday 7 December" */
export function dayLabel(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-AU", { timeZone, weekday: "long", day: "numeric", month: "long" }).format(
    new Date(iso)
  );
}

/** "Mon 7 Dec" */
export function shortDayLabel(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-AU", { timeZone, weekday: "short", day: "numeric", month: "short" })
    .formatToParts(new Date(iso));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("weekday")} ${part("day")} ${part("month")}`;
}

export function unsocialAt(minutes: number): Unsocial | null {
  if (minutes < EARLY_MORNING_START) return "night";
  if (minutes < COMFORTABLE_START) return "early morning";
  if (minutes >= COMFORTABLE_END) return "late evening";
  return null;
}

export interface OtherSide {
  place: "Pakistan" | "Melbourne";
  clock: string;
  dayShift: "same day" | "next day" | "previous day";
  unsocial: Unsocial | null;
}

/** The same instant on the other office's clock, and whether it is an awkward hour there. */
export function otherSide(iso: string, displayTz: BookingTimezone): OtherSide {
  const other = otherZone(displayTz);
  const here = dayKey(iso, displayTz);
  const there = dayKey(iso, other);
  return {
    place: placeName(other),
    clock: clockLabel(iso, other),
    dayShift: there === here ? "same day" : there > here ? "next day" : "previous day",
    unsocial: unsocialAt(localMinutes(iso, other)),
  };
}

/** A time inside comfortable hours in both Pakistan and Melbourne. */
export function suitsBoth(iso: string): boolean {
  return [PAKISTAN_TZ, MELBOURNE_TZ].every((tz) => unsocialAt(localMinutes(iso, tz)) === null);
}

export function partOfDay(iso: string, timeZone: string): PartOfDay {
  const m = localMinutes(iso, timeZone);
  if (m < 12 * 60) return "Morning";
  if (m < 17 * 60) return "Afternoon";
  return "Evening";
}

/** Items grouped by part of day, in Morning / Afternoon / Evening order, empty groups left out. */
export function groupByPartOfDay<T extends { starts_at: string }>(
  items: T[],
  timeZone: string
): Array<[PartOfDay, T[]]> {
  return PARTS_OF_DAY.map((part) => [part, items.filter((i) => partOfDay(i.starts_at, timeZone) === part)] as [
    PartOfDay,
    T[],
  ]).filter(([, list]) => list.length > 0);
}

/** One-line description of a time for screen readers and the "Chosen" line. */
export function describeSlot(iso: string, displayTz: BookingTimezone): string {
  const o = otherSide(iso, displayTz);
  const shift = o.dayShift === "same day" ? "" : `, ${o.dayShift}`;
  const note = o.unsocial ? `, ${o.unsocial} in ${o.place}` : "";
  return `${clockLabel(iso, displayTz)} ${placeName(displayTz)} time, ${o.clock} in ${o.place}${shift}${note}`;
}

/** Calendar days (YYYY-MM-DD) in a zone: `count` days starting the day after `now`. */
export function upcomingDayKeys(now: Date, timeZone: string, count: number): string[] {
  const keys: string[] = [];
  // Step in 24 h increments from noon local time; noon avoids DST edge cases.
  const today = dayKey(now.toISOString(), timeZone);
  let probe = new Date(`${today}T12:00:00Z`);
  while (keys.length < count) {
    probe = new Date(probe.getTime() + 24 * 60 * 60 * 1000);
    const key = probe.toISOString().slice(0, 10);
    if (key > today && !keys.includes(key)) keys.push(key);
  }
  return keys;
}

export interface DaySummary {
  key: string;
  /** "Monday 7 December" */
  label: string;
  weekday: string;
  day: string;
  count: number;
}

/** Labels and the number of times for each calendar day key, in the display zone. */
export function summariseDays<T extends { starts_at: string }>(
  items: T[],
  timeZone: string,
  keys: string[]
): DaySummary[] {
  return keys.map((key) => {
    // Noon UTC on that date is the same calendar date in both Pakistan and Melbourne.
    const noon = `${key}T12:00:00Z`;
    const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", ...o }).format(new Date(noon));
    return {
      key,
      label: fmt({ weekday: "long", day: "numeric", month: "long" }),
      weekday: fmt({ weekday: "short" }),
      day: fmt({ day: "numeric", month: "short" }),
      count: items.filter((i) => dayKey(i.starts_at, timeZone) === key).length,
    };
  });
}

/** The earliest item by start time, or null. */
export function firstAvailable<T extends { starts_at: string }>(items: T[]): T | null {
  return items.reduce<T | null>(
    (best, i) => (!best || new Date(i.starts_at).getTime() < new Date(best.starts_at).getTime() ? i : best),
    null
  );
}
