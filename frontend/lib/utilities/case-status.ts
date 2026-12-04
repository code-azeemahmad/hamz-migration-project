/*
 * Plain-language meaning of each client-visible case status (backend enum
 * CaseClientStatus). Applicants only ever see client_visible_status, never the internal
 * case status. The "next" texts are general guidance, not advice about a specific case;
 * the portal labels them that way. Wording is a draft awaiting the practice's review
 * (ODR-009).
 */

export type CaseTone = "neutral" | "info" | "warning" | "success";

export interface CaseStatusInfo {
  label: string;
  /** Where things stand, in one or two sentences. */
  summary: string;
  /** What usually happens next (general guidance). */
  next: string;
  /** Position on the four-stage progress line (0-based). */
  stage: number;
  /** True when the applicant needs to do something. */
  needsAction: boolean;
  tone: CaseTone;
}

export const CASE_STAGES = ["Received", "Consultation", "Review", "Completed"] as const;

const STATUS: Record<string, CaseStatusInfo> = {
  RECEIVED: {
    label: "Received",
    summary: "We have your matter and will contact you to arrange the next step.",
    next: "Your agent will review what you have sent and get in touch, usually to arrange a consultation.",
    stage: 0,
    needsAction: false,
    tone: "neutral",
  },
  CONSULTATION_SCHEDULED: {
    label: "Consultation booked",
    summary: "A consultation is booked to talk through your situation and options.",
    next: "At the consultation your agent explains your options and what to prepare. Check your appointment details below.",
    stage: 1,
    needsAction: false,
    tone: "info",
  },
  IN_REVIEW: {
    label: "In review",
    summary: "Your agent is working on your matter.",
    next: "Your agent will contact you if anything else is needed. Updates appear here and by email.",
    stage: 2,
    needsAction: false,
    tone: "info",
  },
  ACTION_REQUIRED: {
    label: "Action needed",
    summary: "We need something from you before we can continue.",
    next: "Please check what is needed below. Your matter continues once we have it.",
    stage: 2,
    needsAction: true,
    tone: "warning",
  },
  COMPLETED: {
    label: "Completed",
    summary: "This matter is complete.",
    next: "If you have questions about the outcome or need help with something new, send us a message.",
    stage: 3,
    needsAction: false,
    tone: "success",
  },
};

/** Meaning of a status; unknown values fall back to a neutral reading of the code. */
export function caseStatusInfo(status: string): CaseStatusInfo {
  return (
    STATUS[status] ?? {
      label: status
        .toLowerCase()
        .replace(/_/g, " ")
        .replace(/^./, (c) => c.toUpperCase()),
      summary: "Your agent will update you here.",
      next: "Your agent will contact you about the next step.",
      stage: 0,
      needsAction: false,
      tone: "neutral",
    }
  );
}
