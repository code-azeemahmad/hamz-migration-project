/** Option lists mirroring backend enums (app/models/enums.py). The backend validates every value. */

export const ENQUIRY_STATUSES = [
  "NEW",
  "UNDER_REVIEW",
  "CONTACTED",
  "CONSULTATION_SCHEDULED",
  "CONVERTED_TO_APPLICANT",
  "CLOSED",
  "SPAM",
] as const;

/** Statuses staff may set directly; conversion happens through the convert action. */
export const ENQUIRY_SETTABLE_STATUSES = ENQUIRY_STATUSES.filter((s) => s !== "CONVERTED_TO_APPLICANT");

export const CASE_INTERNAL_STATUSES = [
  "ENQUIRY_RECEIVED",
  "INITIAL_REVIEW",
  "CONSULTATION_BOOKED",
  "CONSULTATION_COMPLETED",
  "SERVICE_ENGAGEMENT_PENDING",
  "ACTIVE_CLIENT",
  "DOCUMENTS_REQUESTED",
  "DOCUMENTS_RECEIVED",
  "UNDER_PROFESSIONAL_REVIEW",
  "FURTHER_ACTION_REQUIRED",
  "COMPLETED_CLOSED",
] as const;

export const CASE_CLIENT_STATUSES = [
  "RECEIVED",
  "CONSULTATION_SCHEDULED",
  "IN_REVIEW",
  "ACTION_REQUIRED",
  "COMPLETED",
] as const;

export const TASK_STATUSES = ["OPEN", "IN_PROGRESS", "BLOCKED", "DONE", "CANCELLED"] as const;
export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const APPOINTMENT_STATUSES = ["PENDING", "CONFIRMED", "CANCELLED", "COMPLETED", "NO_SHOW"] as const;
