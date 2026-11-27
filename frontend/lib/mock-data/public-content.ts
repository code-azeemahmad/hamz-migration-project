import type {
  BusinessPlaceholderProfile,
  NavItem,
  ProcessStep,
  ServiceCategory,
  TrustPillar,
  VisaPathway,
} from "@/types/public";

export const PUBLIC_NAV_ITEMS: NavItem[] = [
  { label: "Home", href: "/" },
  { label: "Our Services", href: "/services" },
  { label: "Visa Pathways", href: "/#visa-pathways" },
  { label: "About Us", href: "/about" },
  { label: "Contact", href: "/contact" },
];

export const BUSINESS_PLACEHOLDER: BusinessPlaceholderProfile = {
  isOwnerVerified: false,
  verificationBadge: "Placeholder — Owner & Legal Verification Pending",
  businessName: "HAMZ Migration",
  marnDisplay: "MARN [Pending Verification]",
  leadConsultantName: "Lead Migration Consultant (Placeholder)",
  leadConsultantTitle: "Registered Migration Agent (Verification Pending)",
  leadConsultantBio:
    "Placeholder consultant profile awaiting owner verification (HM-003). Intended consultation coverage includes Australian skilled migration, student visas, employer-sponsored pathways, and ART review matters.",
  specialties: [
    "Skilled Migration (189 / 190)",
    "Student Visa (Subclass 500)",
    "Employer Sponsored (Subclass 482)",
    "ART & Appeals Support",
  ],
  officeAddress:
    "Melbourne CBD Office Address (Placeholder — Verification Pending)",
  phone: "+61 4XX XXX XXX (Placeholder)",
  email: "enquiries@example-placeholder.invalid",
  officeHours: "Office Hours (Placeholder — Verification Pending)",
  disclaimerNotice:
    "Frontend preview using fictional and placeholder content only. Business identity, MARN registration details, consultation terms, Privacy Policy, and visa descriptions require formal owner and legal verification prior to launch. No visa outcome is guaranteed.",
};

export const VISA_PATHWAYS_MOCK: VisaPathway[] = [
  {
    id: "subclass-189",
    subclass: "Subclass 189",
    title: "Skilled Independent Visa",
    summary:
      "Points-tested permanent pathway for invited skilled workers without state or employer sponsorship.",
    href: "/services#skilled-migration",
  },
  {
    id: "subclass-190",
    subclass: "Subclass 190",
    title: "Skilled Nominated Visa",
    summary:
      "Permanent pathway supported by an Australian state or territory government nomination.",
    href: "/services#skilled-migration",
  },
  {
    id: "subclass-482",
    subclass: "Subclass 482",
    title: "Skills in Demand Visa",
    summary:
      "Employer-sponsored temporary skilled pathway; exact stream details subject to MARA review.",
    href: "/services#employer-sponsored",
    verificationNote: "Terminology pending MARA sign-off (LBV-08)",
  },
  {
    id: "subclass-500",
    subclass: "Subclass 500",
    title: "Student Visa",
    summary:
      "Study in Australia pathway covering course alignment, genuine student preparation, and extensions.",
    href: "/study-in-australia",
  },
];

export const CORE_SERVICES_MOCK: ServiceCategory[] = [
  {
    id: "skilled",
    title: "Skilled Migration Pathways",
    description:
      "Structured pathway planning across Subclass 189, 190, and regional skilled streams with clear documentation milestones.",
    href: "/services#skilled-migration",
    highlights: [
      "Skills assessment planning",
      "EOI & state nomination readiness",
      "Points strategy review (non-automated)",
    ],
  },
  {
    id: "study",
    title: "Study in Australia",
    description:
      "Guidance for Subclass 500 applicants connecting education goals with compliant post-study options.",
    href: "/study-in-australia",
    highlights: [
      "Institution & pathway alignment",
      "Genuine Student narrative preparation",
      "Post-study progression planning",
    ],
  },
  {
    id: "employer-family",
    title: "Employer Sponsored & Family",
    description:
      "Support for Subclass 482 employer sponsorship and partner or family visa preparation.",
    href: "/services#employer-sponsored",
    highlights: [
      "Nomination & sponsorship coordination",
      "Partner & family evidence checklists",
      "Bridging & condition awareness",
    ],
  },
  {
    id: "art-appeals",
    title: "ART & Refusal Reviews",
    description:
      "Careful case review for visa refusals, cancellations, and Administrative Review Tribunal (ART) submissions.",
    href: "/art-appeals",
    highlights: [
      "Decision-record review",
      "Strict statutory deadline triage",
      "Structured submission preparation",
    ],
  },
];

export const HOW_IT_WORKS_MOCK: ProcessStep[] = [
  {
    stepNumber: "01",
    title: "Submit Smart Assessment or Enquiry",
    description:
      "Share your migration goal and current location via a guided intake form. No sensitive passport numbers or files are collected publicly.",
  },
  {
    stepNumber: "02",
    title: "Timezone-Aware Consultation",
    description:
      "Review consultation options with clear PKT (Asia/Karachi) and Melbourne (AEST/AEDT) scheduling visibility once booking opens.",
  },
  {
    stepNumber: "03",
    title: "Authenticated Portal & Document Vault",
    description:
      "After engagement, upload identity and supporting evidence exclusively inside your private authenticated Applicant Portal.",
  },
  {
    stepNumber: "04",
    title: "Registered Agent Review & Case Tracking",
    description:
      "Track approved client-visible milestones, document requests, and secure portal communications with audit transparency.",
  },
];

export const TRUST_PILLARS_MOCK: TrustPillar[] = [
  {
    id: "omara",
    title: "Professional Accountability",
    description:
      "Designed around Registered Migration Agent practice workflows and transparent scope boundaries (MARN details pending verification).",
  },
  {
    id: "residency",
    title: "Australian Privacy Focus",
    description:
      "Architected with strict Australian data residency priorities and zero public document upload exposure (ADR-016).",
  },
  {
    id: "timezone",
    title: "Australia & Pakistan Ready",
    description:
      "Built for applicants across Pakistan and Australia with unambiguous IANA timezone scheduling across PKT and AEST/AEDT.",
  },
];
