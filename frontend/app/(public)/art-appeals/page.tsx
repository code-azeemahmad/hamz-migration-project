import { PlaceholderRouteView } from "@/components/public/placeholder-route-view";

export default function ArtAppealsPage() {
  return (
    <PlaceholderRouteView
      badge="Placeholder Route · HM-003 Pending"
      title="ART & Appeals"
      description="Placeholder page for Administrative Review Tribunal (ART), refusal, and cancellation review inquiries."
      governanceNotes={[
        "Legal disclaimers and statutory deadline warnings must be reviewed by qualified counsel before release.",
        "Sensitive refusal records are only uploaded inside the authenticated Applicant Portal after engagement (ADR-016).",
      ]}
    />
  );
}
