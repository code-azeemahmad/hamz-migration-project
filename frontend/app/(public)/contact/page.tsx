import type { Metadata } from "next";
import { ContactEnquirySection } from "@/components/public/contact-enquiry-form";

export const metadata: Metadata = {
  title: "Contact",
  description: "Send HAMZ Migration a question, or find our Melbourne office, phone and email.",
};

export default function ContactPage() {
  return <ContactEnquirySection />;
}
