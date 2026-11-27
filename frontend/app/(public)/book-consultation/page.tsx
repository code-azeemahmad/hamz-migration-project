import { PlaceholderRouteView } from "@/components/public/placeholder-route-view";

export default function BookConsultationPage() {
  return (
    <PlaceholderRouteView
      badge="Placeholder Route · ADR-004 OPEN · ADR-016 Enforced"
      title="Book a Consultation"
      description="Placeholder consultation booking preview. Live calendar availability and slot locking remain paused while ADR-004 (scheduling provider) is OPEN."
      governanceNotes={[
        "ADR-004 remains OPEN: no external scheduling provider dependency is introduced yet.",
        "ADR-016 CRITICAL: Public Step 3 document upload is permanently excluded; uploads occur only inside the authenticated Applicant Portal.",
        "WhatsApp notifications are excluded in Release 1 per ADR-007 (email-only).",
        "Consultation types, durations, and pricing require owner confirmation (LBV-07).",
      ]}
    />
  );
}
