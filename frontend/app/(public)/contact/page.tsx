import { PlaceholderRouteView } from "@/components/public/placeholder-route-view";

export default function ContactPage() {
  return (
    <PlaceholderRouteView
      badge="Placeholder Route · Backend Not Yet Active"
      title="Contact Us"
      description="Placeholder contact page. Public enquiry submission API (/api/v1/public/enquiries) will be wired in later authorized phases."
      governanceNotes={[
        "Never collects passport numbers or file uploads via public forms (docs/01 §5, ADR-016).",
        "Office address, phone, email, and office hours are placeholders pending HM-003.",
      ]}
    />
  );
}
