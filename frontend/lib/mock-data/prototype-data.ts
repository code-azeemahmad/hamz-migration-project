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

export interface PortalCaseMock {
  id: string;
  caseReference: string;
  visaTitle: string;
  clientVisibleStatus: "RECEIVED" | "CONSULTATION_SCHEDULED" | "IN_REVIEW" | "ACTION_REQUIRED" | "COMPLETED";
  lastUpdated: string;
  nextMilestone: string;
}

export interface PortalDocumentMock {
  id: string;
  title: string;
  category: string;
  requestStatus: "REQUESTED" | "RECEIVED" | "ACCEPTED" | "REJECTED";
  scanStatus: "PENDING_UPLOAD" | "CLEAN" | "QUARANTINED";
  updatedAt: string;
}

export interface PortalMessageMock {
  id: string;
  senderLabel: string;
  sentAt: string;
  body: string;
  isFromStaff: boolean;
}

export interface AdminApplicationMock {
  id: string;
  clientName: string;
  visaSubclass: string;
  submittedLabel: string;
  documentsProgress: string;
  reviewStatus: "Pending Review" | "Verified" | "Incomplete" | "Approved";
  clientVisibleStatus: string;
  internalStaffNote: string;
  clientVisibleMessage: string;
}

export interface AdminConsultationMock {
  id: string;
  clientName: string;
  topic: string;
  utcIso: string;
  modeLabel: string;
  prepNote: string;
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

export const PORTAL_DEMO_APPLICANT = {
  fullName: "Amina Tariq (Fictional Demo Applicant)",
  email: "amina.demo@example.invalid",
  location: "Lahore, Pakistan",
  preferredTimezone: "Asia/Karachi",
  assignedConsultant: "Demo Consultant (Placeholder)",
};

export const PORTAL_CASES_MOCK: PortalCaseMock[] = [
  {
    id: "case-1",
    caseReference: "HM-DEMO-2026-014",
    visaTitle: "Subclass 189 — Skilled Independent Pathway",
    clientVisibleStatus: "ACTION_REQUIRED",
    lastUpdated: "2026-11-27",
    nextMilestone: "Upload updated English proficiency score report inside Documents tab",
  },
  {
    id: "case-2",
    caseReference: "HM-DEMO-2026-009",
    visaTitle: "Skills Assessment Preparation",
    clientVisibleStatus: "IN_REVIEW",
    lastUpdated: "2026-11-24",
    nextMilestone: "Consultant review of employment reference letters",
  },
];

export const PORTAL_DOCUMENTS_MOCK: PortalDocumentMock[] = [
  {
    id: "doc-1",
    title: "Academic Degree & Transcript",
    category: "Education",
    requestStatus: "ACCEPTED",
    scanStatus: "CLEAN",
    updatedAt: "2026-11-22",
  },
  {
    id: "doc-2",
    title: "Employment Experience Reference",
    category: "Employment",
    requestStatus: "RECEIVED",
    scanStatus: "CLEAN",
    updatedAt: "2026-11-25",
  },
  {
    id: "doc-3",
    title: "English Test Score Report",
    category: "English",
    requestStatus: "REQUESTED",
    scanStatus: "PENDING_UPLOAD",
    updatedAt: "2026-11-27",
  },
];

export const PORTAL_MESSAGES_MOCK: PortalMessageMock[] = [
  {
    id: "msg-1",
    senderLabel: "Demo Case Team",
    sentAt: "2026-11-26 14:15 PKT",
    body: "Please review the requested English test document item in your portal checklist. Do not email sensitive documents directly.",
    isFromStaff: true,
  },
  {
    id: "msg-2",
    senderLabel: "Amina Tariq (Demo)",
    sentAt: "2026-11-26 16:02 PKT",
    body: "Thank you — I will upload the updated report once my test result is released.",
    isFromStaff: false,
  },
];

export const ADMIN_APPLICATIONS_MOCK: AdminApplicationMock[] = [
  {
    id: "app-1",
    clientName: "Zainab Ahmed (Demo)",
    visaSubclass: "Subclass 189",
    submittedLabel: "Today, 10:45 AM",
    documentsProgress: "4/5 Clean",
    reviewStatus: "Pending Review",
    clientVisibleStatus: "IN_REVIEW",
    internalStaffNote:
      "INTERNAL STAFF NOTE (Hidden from Applicant): Verify employment reference dates for 2022–2024 before EOI draft.",
    clientVisibleMessage:
      "Your employment documents have been received and are queued for review.",
  },
  {
    id: "app-2",
    clientName: "Bilal Mahmood (Demo)",
    visaSubclass: "Subclass 500",
    submittedLabel: "Yesterday",
    documentsProgress: "5/5 Clean",
    reviewStatus: "Verified",
    clientVisibleStatus: "IN_REVIEW",
    internalStaffNote:
      "INTERNAL STAFF NOTE (Hidden from Applicant): Genuine Student statement draft checked; awaiting CoE confirmation.",
    clientVisibleMessage:
      "All requested initial study documents passed verification checks.",
  },
  {
    id: "app-3",
    clientName: "Sara Qureshi (Demo)",
    visaSubclass: "Subclass 190",
    submittedLabel: "24 Nov 2026",
    documentsProgress: "3/5 Clean",
    reviewStatus: "Incomplete",
    clientVisibleStatus: "ACTION_REQUIRED",
    internalStaffNote:
      "INTERNAL STAFF NOTE (Hidden from Applicant): Follow up if English score expires next quarter.",
    clientVisibleMessage:
      "Two requested documents are still pending upload in your portal.",
  },
  {
    id: "app-4",
    clientName: "David Mercer (Demo)",
    visaSubclass: "Subclass 482",
    submittedLabel: "22 Nov 2026",
    documentsProgress: "5/5 Clean",
    reviewStatus: "Approved",
    clientVisibleStatus: "COMPLETED",
    internalStaffNote:
      "INTERNAL STAFF NOTE (Hidden from Applicant): Employer nomination checklist signed off.",
    clientVisibleMessage:
      "Your document pack review for this milestone is complete.",
  },
];

export const ADMIN_UPCOMING_CONSULTATIONS_MOCK: AdminConsultationMock[] = [
  {
    id: "con-1",
    clientName: "Faisal Malik (Demo)",
    topic: "Subclass 189 Assessment",
    utcIso: "2026-12-14T06:30:00Z",
    modeLabel: "Online Video (Private Link)",
    prepNote: "Initial 30m preview",
  },
  {
    id: "con-2",
    clientName: "Maryum Bibi (Demo)",
    topic: "Subclass 500 Student Visa",
    utcIso: "2026-12-14T09:00:00Z",
    modeLabel: "Online Video (Private Link)",
    prepNote: "Document checklist follow-up",
  },
  {
    id: "con-3",
    clientName: "Kamran Lodhi (Demo)",
    topic: "Subclass 482 Employer Sponsor",
    utcIso: "2026-12-14T11:30:00Z",
    modeLabel: "Phone Consultation",
    prepNote: "Preliminary sponsorship review",
  },
];
