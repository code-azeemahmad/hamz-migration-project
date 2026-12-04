import type { Metadata } from "next";
import { SmartAssessmentWizard } from "@/components/public/smart-assessment-wizard";

export const metadata: Metadata = {
  title: "Visa assessment",
  description: "Answer a few questions so a registered migration agent can review your situation.",
};

export default function SmartAssessmentPage() {
  return <SmartAssessmentWizard />;
}
