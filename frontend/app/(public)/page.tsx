import { AssessmentCtaSection } from "@/components/public/assessment-cta-section";
import { ConsultantProfileSection } from "@/components/public/consultant-profile-section";
import { CoreServicesSection } from "@/components/public/core-services-section";
import { HeroSection } from "@/components/public/hero-section";
import { HowItWorksSection } from "@/components/public/how-it-works-section";
import { OfficeContactSection } from "@/components/public/office-contact-section";
import { TrustCredentialsSection } from "@/components/public/trust-credentials-section";
import { VisaPathwaysSection } from "@/components/public/visa-pathways-section";

export default function HomePage() {
  return (
    <>
      {/* Who and what */}
      <HeroSection />
      {/* Why trust us */}
      <TrustCredentialsSection />
      {/* What we do and for whom */}
      <CoreServicesSection />
      <VisaPathwaysSection />
      <ConsultantProfileSection />
      {/* How to start */}
      <HowItWorksSection />
      <AssessmentCtaSection />
      <OfficeContactSection />
    </>
  );
}
