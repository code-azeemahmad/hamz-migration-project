import type { Metadata } from "next";
import { ConsultationBookingFlow } from "@/components/public/consultation-booking-flow";

export const metadata: Metadata = {
  title: "Book a consultation",
  description: "Choose a consultation time online, shown in Pakistan and Melbourne time.",
};

export default function BookConsultationPage() {
  return <ConsultationBookingFlow />;
}
