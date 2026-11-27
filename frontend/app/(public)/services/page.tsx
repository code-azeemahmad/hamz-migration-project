import { PlaceholderRouteView } from "@/components/public/placeholder-route-view";

export default function ServicesPage() {
  return (
    <PlaceholderRouteView
      badge="Placeholder Route · HM-003 Pending"
      title="Our Services & Visa Pathways"
      description="Placeholder overview for Skilled Migration (189/190), Employer Sponsored (Subclass 482 — Skills in Demand), Study in Australia (500), and Family pathways."
      governanceNotes={[
        "All visa subclass descriptions and legal claims require Registered Migration Agent review (LBV-08).",
        "No automated eligibility decisions or outcome guarantees are presented.",
      ]}
    />
  );
}
