export interface DualTimezoneDisplay {
  karachiTime: string;
  karachiZone: string;
  melbourneTime: string;
  melbourneZone: string;
  dayShiftLabel: string;
}

const KARACHI_TZ = "Asia/Karachi";
const MELBOURNE_TZ = "Australia/Melbourne";

/**
 * Formats an instant into both Asia/Karachi (PKT) and Australia/Melbourne
 * (date-specific AEST/AEDT) using IANA timezone rules rather than fixed offsets.
 */
export function formatDualTimezoneInstant(date: Date): DualTimezoneDisplay {
  const timeOpts: Intl.DateTimeFormatOptions = {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  };

  const karachiTime = new Intl.DateTimeFormat("en-AU", {
    ...timeOpts,
    timeZone: KARACHI_TZ,
  }).format(date);

  const melbourneTime = new Intl.DateTimeFormat("en-AU", {
    ...timeOpts,
    timeZone: MELBOURNE_TZ,
  }).format(date);

  const melbourneZoneParts = new Intl.DateTimeFormat("en-AU", {
    timeZone: MELBOURNE_TZ,
    timeZoneName: "short",
  }).formatToParts(date);
  const melbourneZone =
    melbourneZoneParts.find((part) => part.type === "timeZoneName")?.value ??
    "AEST/AEDT";

  const karachiDay = new Intl.DateTimeFormat("en-CA", {
    timeZone: KARACHI_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

  const melbourneDay = new Intl.DateTimeFormat("en-CA", {
    timeZone: MELBOURNE_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

  const dayShiftLabel = melbourneDay > karachiDay ? "+1d" : "Same day";

  return {
    karachiTime,
    karachiZone: "PKT",
    melbourneTime,
    melbourneZone,
    dayShiftLabel,
  };
}
