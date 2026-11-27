import { PlaceholderRouteView } from "@/components/public/placeholder-route-view";

export default function TermsPage() {
  return (
    <PlaceholderRouteView
      badge="UNVERIFIED LEGAL DRAFT · LBV-10 Pending"
      title="Terms & Conditions — Unverified Draft"
      description="DRAFT ONLY — NOT FOR PRODUCTION USE. Awaiting legally reviewed website Terms & Conditions and consultation engagement terms."
      governanceNotes={[
        "Draft status: Consultation pricing, cancellation windows, and engagement terms are unverified.",
        "Requires formal legal review prior to public launch (LBV-10).",
      ]}
    />
  );
}
