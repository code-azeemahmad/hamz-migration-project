import { PlaceholderRouteView } from "@/components/public/placeholder-route-view";

export default function TermsPage() {
  return (
    <PlaceholderRouteView
      badge="Legal Placeholder · LBV-10 Pending"
      title="Terms & Conditions (Draft Placeholder)"
      description="Awaiting legally reviewed website Terms & Conditions and consultation booking terms."
      governanceNotes={[
        "Requires formal legal review prior to public launch (LBV-10).",
      ]}
    />
  );
}
