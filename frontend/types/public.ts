export interface NavItem {
  label: string;
  href: string;
}

export interface VisaPathway {
  id: string;
  subclass: string;
  title: string;
  summary: string;
  href: string;
  verificationNote?: string;
}

export interface ServiceCategory {
  id: string;
  title: string;
  description: string;
  href: string;
  highlights: string[];
}

export interface ProcessStep {
  stepNumber: string;
  title: string;
  description: string;
}

export interface TrustPillar {
  id: string;
  title: string;
  description: string;
}

export interface BusinessPlaceholderProfile {
  isOwnerVerified: false;
  verificationBadge: string;
  businessName: string;
  marnDisplay: string;
  leadConsultantName: string;
  leadConsultantTitle: string;
  leadConsultantBio: string;
  specialties: string[];
  officeAddress: string;
  phone: string;
  email: string;
  officeHours: string;
  disclaimerNotice: string;
}
