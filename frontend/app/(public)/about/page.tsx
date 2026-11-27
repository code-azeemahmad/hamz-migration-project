import { PlaceholderRouteView } from "@/components/public/placeholder-route-view";

export default function AboutPage() {
  return (
    <PlaceholderRouteView
      badge="Placeholder Route · LBV-01 to LBV-06 Pending"
      title="About HAMZ Migration"
      description="Placeholder practice and Registered Migration Agent profile page awaiting owner verification."
      governanceNotes={[
        "Legal entity name, MARN registration number, lead consultant bio, and Melbourne office contact details remain unverified placeholders.",
        "Actual MARN credentials will only be published after formal owner and OMARA verification sign-off.",
      ]}
    />
  );
}
