export interface ConsultationOptionMock {
  id: string;
  label: string;
  durationMinutes: number;
  summary: string;
}

export interface MockBookingSlot {
  id: string;
  utcIso: string;
  available: boolean;
}


export const ASSESSMENT_AREAS = [
  { id: "skilled", label: "Skilled Migration (189 / 190 / 491)", hint: "Points-tested or state-nominated work pathways" },
  { id: "student", label: "Study in Australia (Subclass 500)", hint: "University, VET, or post-study transition" },
  { id: "employer_sponsored", label: "Employer Sponsored (Subclass 482)", hint: "Skilled employer nomination pathways" },
  { id: "partner_family", label: "Partner & Family Migration", hint: "Spouse, de facto, or family sponsorship" },
  { id: "visitor", label: "Visitor & Short Stay", hint: "Tourism or family visit inquiries" },
  { id: "refusal_art", label: "Refusal, Cancellation or ART Review", hint: "Time-sensitive decision review matters" },
  { id: "other", label: "Other Migration Enquiry", hint: "General consultation request" },
] as const;

export const ENQUIRY_CATEGORIES = [
  "General Migration Question",
  "Skilled Migration Consultation",
  "Student Visa & Admissions",
  "Employer Sponsorship",
  "ART / Refusal Review",
  "Existing Client Portal Support",
] as const;

export const CONSULTATION_OPTIONS_MOCK: ConsultationOptionMock[] = [
  {
    id: "initial-30",
    label: "Initial Migration Consultation (Draft)",
    durationMinutes: 30,
    summary: "General pathway orientation & document readiness overview.",
  },
  {
    id: "detailed-60",
    label: "Detailed Strategy Consultation (Draft)",
    durationMinutes: 60,
    summary: "In-depth case history and multi-pathway planning.",
  },
  {
    id: "student-30",
    label: "Student Pathway Consultation (Draft)",
    durationMinutes: 30,
    summary: "Subclass 500 alignment and study progression discussion.",
  },
  {
    id: "art-45",
    label: "ART & Refusal Review Consultation (Draft)",
    durationMinutes: 45,
    summary: "Preliminary review of refusal timeline and options.",
  },
];

export const BOOKING_DATES_MOCK = [
  { isoDate: "2026-12-14", label: "Mon, 14 Dec 2026" },
  { isoDate: "2026-12-15", label: "Tue, 15 Dec 2026" },
  { isoDate: "2026-12-16", label: "Wed, 16 Dec 2026" },
  { isoDate: "2026-12-21", label: "Mon, 21 Dec 2026" },
] as const;

export const BOOKING_SLOTS_BY_DATE_MOCK: Record<string, MockBookingSlot[]> = {
  "2026-12-14": [
    { id: "s1", utcIso: "2026-12-14T05:00:00Z", available: true },
    { id: "s2", utcIso: "2026-12-14T06:30:00Z", available: true },
    { id: "s3", utcIso: "2026-12-14T08:00:00Z", available: true },
    { id: "s4", utcIso: "2026-12-14T09:30:00Z", available: false },
    { id: "s5", utcIso: "2026-12-14T11:00:00Z", available: true },
    { id: "s6", utcIso: "2026-12-14T12:30:00Z", available: true },
  ],
  "2026-12-15": [
    { id: "s7", utcIso: "2026-12-15T05:30:00Z", available: true },
    { id: "s8", utcIso: "2026-12-15T07:00:00Z", available: true },
    { id: "s9", utcIso: "2026-12-15T09:00:00Z", available: true },
    { id: "s10", utcIso: "2026-12-15T11:30:00Z", available: true },
  ],
  "2026-12-16": [
    { id: "s11", utcIso: "2026-12-16T06:00:00Z", available: true },
    { id: "s12", utcIso: "2026-12-16T08:30:00Z", available: true },
    { id: "s13", utcIso: "2026-12-16T10:30:00Z", available: true },
  ],
  "2026-12-21": [
    { id: "s14", utcIso: "2026-12-21T06:30:00Z", available: true },
    { id: "s15", utcIso: "2026-12-21T08:00:00Z", available: true },
  ],
};
