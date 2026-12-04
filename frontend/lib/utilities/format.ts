/** Display formatting shared by the applicant portal and staff workspace. */

const MELBOURNE_TZ = "Australia/Melbourne";

/** "UNDER_REVIEW" -> "Under review". */
export function formatStatus(value: string | null | undefined): string {
  if (!value) return "—";
  const words = value.toLowerCase().split("_").filter(Boolean);
  if (words.length === 0) return "—";
  return [words[0][0].toUpperCase() + words[0].slice(1), ...words.slice(1)].join(" ");
}

/** Formats an ISO instant in the given IANA zone (default Melbourne) with the zone label. */
export function formatDateTime(
  iso: string | null | undefined,
  timeZone: string = MELBOURNE_TZ
): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat("en-AU", {
      timeZone,
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: MELBOURNE_TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The browser's IANA timezone, falling back to Melbourne. */
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || MELBOURNE_TZ;
  } catch {
    return MELBOURNE_TZ;
  }
}
