import type {
  BusinessPlaceholderProfile,
  NavItem,
  ProcessStep,
  ServiceCategory,
  TrustPillar,
  VisaPathway,
} from "@/types/public";

export const PUBLIC_NAV_ITEMS: NavItem[] = [
  { label: "Services", href: "/services" },
  { label: "Study in Australia", href: "/study-in-australia" },
  { label: "ART & appeals", href: "/art-appeals" },
  { label: "About", href: "/about" },
  { label: "Contact", href: "/contact" },
];

// Business identity confirmed by the owner on 2026-12-04 (LBV-01 to LBV-06, ODR-006).
// Legal documents and visa copy review (LBV-08 to LBV-14) remain pending.
export const BUSINESS_PLACEHOLDER: BusinessPlaceholderProfile = {
  isOwnerVerified: true,
  verificationBadge: "Business details owner-confirmed · Legal review pending",
  businessName: "HAMZ Migration",
  tagline: "Australian Migration & Study Services",
  marnDisplay: "MARN 2619642",
  leadConsultantName: "Hamza Asghar",
  leadConsultantTitle: "Migration Practitioner",
  leadConsultantPhoto: {
    src: "/images/team/hamza-asghar.png",
    alt: "Hamza Asghar, Migration Practitioner at HAMZ Migration",
    width: 510,
    height: 497,
  },
  leadConsultantBio:
    "Hamza Asghar (MARN 2619642) leads HAMZ Migration from Melbourne, providing Australian migration and study services. Consultation coverage includes Australian skilled migration, student visas, employer-sponsored pathways, and ART review matters.",
  specialties: [
    "Skilled Migration (189 / 190)",
    "Student Visa (Subclass 500)",
    "Employer Sponsored (Subclass 482)",
    "ART & Appeals Support",
  ],
  officeAddress: "Level 26, 360 Collins St, Melbourne VIC 3000",
  phone: "+61 404 440 440",
  whatsapp: "+61 404 440 440",
  email: "hello@hamzmigration.com",
  officeHours: "Mon–Wed, 10am–4pm (Melbourne time) · Thu–Sun closed",
  disclaimerNotice:
    "Information on this website is general in nature and is not immigration advice. No visa outcome is guaranteed. HAMZ Migration is not part of, or endorsed by, the Australian Government. The Privacy Policy, Terms and visa content are pending professional review.",
};

export const VISA_PATHWAYS_MOCK: VisaPathway[] = [
  {
    id: "subclass-189",
    subclass: "Subclass 189",
    title: "Skilled Independent visa",
    summary: "A points-tested permanent visa for invited skilled workers. No sponsor or nomination needed.",
    href: "/services#skilled-migration",
  },
  {
    id: "subclass-190",
    subclass: "Subclass 190",
    title: "Skilled Nominated visa",
    summary: "A permanent visa for skilled workers nominated by an Australian state or territory.",
    href: "/services#skilled-migration",
  },
  {
    id: "subclass-482",
    subclass: "Subclass 482",
    title: "Skills in Demand visa",
    summary: "A temporary visa for skilled workers sponsored by an Australian employer.",
    href: "/services#employer-sponsored",
  },
  {
    id: "subclass-500",
    subclass: "Subclass 500",
    title: "Student visa",
    summary: "For full-time study in Australia, from choosing a course to planning what comes next.",
    href: "/study-in-australia",
  },
];

export const CORE_SERVICES_MOCK: ServiceCategory[] = [
  {
    id: "skilled",
    title: "Skilled migration",
    description:
      "For skilled workers looking at permanent or regional visas, such as subclasses 189, 190 and 491.",
    href: "/services#skilled-migration",
    highlights: [
      "Skills assessment planning",
      "Expression of interest and state nomination",
      "Checking your points with you",
    ],
  },
  {
    id: "study",
    title: "Study in Australia",
    description:
      "For students applying for a subclass 500 visa, from choosing a course to options after graduation.",
    href: "/study-in-australia",
    highlights: [
      "Course and provider choice",
      "Genuine Student requirement",
      "Options after you graduate",
    ],
  },
  {
    id: "employer-family",
    title: "Employer sponsored and family",
    description:
      "For workers with an employer willing to sponsor them, and for partners and family of Australians.",
    href: "/services#employer-sponsored",
    highlights: [
      "Sponsorship and nomination",
      "Partner and family evidence",
      "Bridging visas and conditions",
    ],
  },
  {
    id: "art-appeals",
    title: "Refusals and ART appeals",
    description:
      "For people whose visa was refused or cancelled and who are considering a review at the Administrative Review Tribunal.",
    href: "/art-appeals",
    highlights: [
      "Reading the decision record",
      "Checking review deadlines early",
      "Preparing your submission",
    ],
  },
];

export const HOW_IT_WORKS_MOCK: ProcessStep[] = [
  {
    stepNumber: "1",
    title: "Tell us about your situation",
    description:
      "Send an enquiry or answer the assessment questions. We don't ask for documents at this stage.",
  },
  {
    stepNumber: "2",
    title: "Book a consultation",
    description:
      "Choose a time online, shown in Pakistan and Melbourne time. Meet online, by phone or in Melbourne.",
  },
  {
    stepNumber: "3",
    title: "Talk through your options",
    description:
      "Your agent explains the visas that may suit you, what each one involves and what to prepare.",
  },
  {
    stepNumber: "4",
    title: "Follow your case online",
    description:
      "As a client, you share documents, see progress and message your agent in your private account.",
  },
];

export const TRUST_PILLARS_MOCK: TrustPillar[] = [
  {
    id: "omara",
    title: "Registered migration agent",
    description: `${BUSINESS_PLACEHOLDER.leadConsultantName} is registered with OMARA (${BUSINESS_PLACEHOLDER.marnDisplay}). You can check any agent's registration at mara.gov.au.`,
  },
  {
    id: "privacy",
    title: "Your documents stay private",
    description:
      "We never ask for documents on the public website. Clients upload them to a private account.",
  },
  {
    id: "timezone",
    title: "Australia and Pakistan",
    description:
      "Consultations online, by phone or in Melbourne, with every time shown in both Pakistan and Melbourne time.",
  },
];
