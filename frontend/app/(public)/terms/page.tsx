import type { Metadata } from "next";
import { ContentPage, TextLink } from "@/components/public/content-page";

export const metadata: Metadata = {
  title: "Terms",
  description: "Terms of use for the HAMZ Migration website (draft).",
};

export default function TermsPage() {
  return (
    <ContentPage
      title="Terms of use"
      intro={<p>The terms for using this website and your HAMZ Migration account.</p>}
      draftNote="Draft: these terms have not yet been reviewed by a lawyer and are not in force. Terms for paid services will be set out in a written agreement before any work starts."
      sections={[
        {
          heading: "Information on this website",
          body: (
            <p>
              The information on this website is general. It is not immigration advice for your
              situation. See the <TextLink href="/disclaimer">disclaimer</TextLink>.
            </p>
          ),
        },
        {
          heading: "Booking a consultation",
          body: (
            <p>
              A consultation is booked once you confirm it in your account and we email you a
              confirmation. Fees and cancellation terms will be added here once they have been
              reviewed.
            </p>
          ),
        },
        {
          heading: "Your account",
          body: (
            <p>
              Keep your sign-in details private and tell us straight away if you think someone
              else has used your account. Only upload documents that belong to you or that you
              have permission to share.
            </p>
          ),
        },
        {
          heading: "Changes",
          body: <p>We may update these terms. The current version will always be on this page.</p>,
        },
      ]}
    />
  );
}
