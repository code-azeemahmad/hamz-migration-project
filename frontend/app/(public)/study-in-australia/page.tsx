import { PlaceholderRouteView } from "@/components/public/placeholder-route-view";

export default function StudyInAustraliaPage() {
  return (
    <PlaceholderRouteView
      badge="Placeholder Route · HM-003 Pending"
      title="Study in Australia (Subclass 500)"
      description="Placeholder education and Student Visa pathway page awaiting approved content."
      governanceNotes={[
        "Final educational institution partner claims and student pathway copy require owner verification.",
        "No public document upload is permitted here (ADR-016).",
      ]}
    />
  );
}
