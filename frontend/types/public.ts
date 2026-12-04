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

export interface ConsultantPhoto {
  src: string;
  alt: string;
  width: number;
  height: number;
}

export interface BusinessPlaceholderProfile {
  isOwnerVerified: boolean;
  verificationBadge: string;
  businessName: string;
  tagline: string;
  marnDisplay: string;
  leadConsultantName: string;
  leadConsultantTitle: string;
  leadConsultantPhoto: ConsultantPhoto;
  leadConsultantBio: string;
  specialties: string[];
  officeAddress: string;
  phone: string;
  whatsapp: string;
  email: string;
  officeHours: string;
  disclaimerNotice: string;
}
