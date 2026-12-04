/**
 * Carries a time chosen on the public booking page into the applicant portal.
 *
 * The public page cannot book (applicants must be signed in). It sends the visitor to
 * `/login?redirect=/portal?book=1&type=…&start=…`, and the portal reads these query
 * parameters to prefill its booking form. The parameters hold only public catalogue
 * identifiers (consultation type, consultant, start time) and display preferences:
 * never a name, email or anything about the applicant.
 *
 * Everything here is untrusted input. It is checked strictly and only used to
 * preselect choices; the backend validates the booking again and remains the authority.
 */

export const BOOKING_TIMEZONES = ["Asia/Karachi", "Australia/Melbourne"] as const;
export type BookingTimezone = (typeof BOOKING_TIMEZONES)[number];

export const MEETING_MODES = ["ONLINE_VIDEO", "PHONE", "IN_PERSON_MELBOURNE"] as const;
export type MeetingMode = (typeof MEETING_MODES)[number];

export interface BookingPreselection {
  consultationTypeId: string;
  startsAt: string;
  consultantUserId?: string;
  meetingMode?: MeetingMode;
  timezone?: BookingTimezone;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// ISO 8601 instant with an explicit offset, as the slot API returns it.
const ISO_INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

function isIsoInstant(value: unknown): value is string {
  return (
    typeof value === "string" &&
    ISO_INSTANT_RE.test(value) &&
    !Number.isNaN(new Date(value).getTime())
  );
}

function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}

/** The portal path that opens the booking form with this choice preselected. */
export function buildPortalBookingPath(selection: BookingPreselection): string {
  const params = new URLSearchParams({ book: "1" });
  if (isUuid(selection.consultationTypeId) && isIsoInstant(selection.startsAt)) {
    params.set("type", selection.consultationTypeId);
    params.set("start", selection.startsAt);
    if (isUuid(selection.consultantUserId)) params.set("consultant", selection.consultantUserId);
  }
  if (isOneOf(MEETING_MODES, selection.meetingMode)) params.set("mode", selection.meetingMode);
  if (isOneOf(BOOKING_TIMEZONES, selection.timezone)) params.set("tz", selection.timezone);
  return `/portal?${params.toString()}`;
}

/** Login link that returns to the portal booking form after sign-in. */
export function buildLoginToBookPath(selection: BookingPreselection): string {
  return `/login?redirect=${encodeURIComponent(buildPortalBookingPath(selection))}`;
}

export interface ParsedBookingRequest {
  /** The URL asked for the booking form (`book=1`). */
  open: boolean;
  /** A valid preselected slot, or null when none was given or it failed validation. */
  preselection: Partial<BookingPreselection> | null;
}

/**
 * Reads `?book=1&type=&start=&consultant=&mode=&tz=` from a query string.
 * Invalid values are dropped one by one; a slot needs both a valid type and start.
 */
export function parseBookingRequest(search: string): ParsedBookingRequest {
  const params = new URLSearchParams(search);
  if (params.get("book") !== "1") return { open: false, preselection: null };

  const pre: Partial<BookingPreselection> = {};
  const type = params.get("type");
  const start = params.get("start");
  if (isUuid(type) && isIsoInstant(start)) {
    pre.consultationTypeId = type;
    pre.startsAt = start;
    const consultant = params.get("consultant");
    if (isUuid(consultant)) pre.consultantUserId = consultant;
  } else if (isUuid(type)) {
    pre.consultationTypeId = type;
  }
  const mode = params.get("mode");
  if (isOneOf(MEETING_MODES, mode)) pre.meetingMode = mode;
  const tz = params.get("tz");
  if (isOneOf(BOOKING_TIMEZONES, tz)) pre.timezone = tz;

  return { open: true, preselection: Object.keys(pre).length > 0 ? pre : null };
}

/** True when two ISO instants name the same moment (formats from different sources may differ). */
export function sameInstant(a: string, b: string): boolean {
  const ta = new Date(a).getTime();
  const tb = new Date(b).getTime();
  return !Number.isNaN(ta) && ta === tb;
}
