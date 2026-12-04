/*
 * One place that decides the colour of a status badge, so the same status looks the same
 * in every staff list. Colour is never the only signal: the badge always shows the words.
 */

export type StatusTone = "neutral" | "info" | "warning" | "success" | "danger";

export const STATUS_TONES: Record<string, StatusTone> = {
  // Needs someone to act
  NEW: "warning",
  PENDING: "warning",
  RECEIVED: "warning",
  ACTION_REQUIRED: "warning",
  FURTHER_ACTION_REQUIRED: "warning",
  DOCUMENTS_RECEIVED: "warning",
  BLOCKED: "warning",
  QUARANTINED: "warning",
  PENDING_UPLOAD: "warning",
  PENDING_SCAN: "warning",
  OPEN: "warning",
  // In progress
  UNDER_REVIEW: "info",
  INITIAL_REVIEW: "info",
  UNDER_PROFESSIONAL_REVIEW: "info",
  QUEUED: "info",
  SCANNING: "info",
  CONTACTED: "info",
  IN_PROGRESS: "info",
  IN_REVIEW: "info",
  CONSULTATION_SCHEDULED: "info",
  REQUESTED: "info",
  // Done well
  ACCEPTED: "success",
  AVAILABLE: "success",
  CLEAN: "success",
  COMPLETED: "success",
  COMPLETED_CLOSED: "success",
  CONFIRMED: "success",
  CONVERTED_TO_APPLICANT: "success",
  DONE: "success",
  SUCCESS: "success",
  ACTIVE: "success",
  // Went wrong or stopped
  REJECTED: "danger",
  INFECTED: "danger",
  FAILED: "danger",
  DENIED: "danger",
  DENY: "danger",
  ERROR: "danger",
  SCAN_ERROR: "danger",
  DEAD_LETTER: "danger",
  SPAM: "danger",
  NO_SHOW: "danger",
};

export function statusTone(status: string | null | undefined): StatusTone {
  return (status && STATUS_TONES[status]) || "neutral";
}
