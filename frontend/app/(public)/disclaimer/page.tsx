import type { Metadata } from "next";
import { ContentPage, TextLink } from "@/components/public/content-page";

export const metadata: Metadata = {
  title: "Disclaimer",
  description: "About the information on the HAMZ Migration website (draft).",
};

export default function DisclaimerPage() {
  return (
    <ContentPage
      title="Disclaimer"
      intro={<p>Please read this before relying on anything on this website.</p>}
      draftNote="Draft: this disclaimer has not yet been reviewed by a lawyer and is not in force."
      sections={[
        {
          heading: "General information only",
          body: (
            <p>
              The information on this website is general and may not suit your situation. It is
              not immigration advice. Visa rules change often; always check the current
              requirements at{" "}
              <TextLink href="https://immi.homeaffairs.gov.au">immi.homeaffairs.gov.au</TextLink>{" "}
              or speak with a registered migration agent.
            </p>
          ),
        },
        {
          heading: "No guaranteed outcome",
          body: (
            <p>
              Visa decisions are made by the Australian Government. No migration agent can
              promise that a visa will be granted.
            </p>
          ),
        },
        {
          heading: "The online assessment",
          body: (
            <p>
              The assessment collects information for your agent to review. It does not decide
              whether you are eligible for a visa; a person reviews every answer.
            </p>
          ),
        },
        {
          heading: "Not a government website",
          body: <p>HAMZ Migration is not part of, or endorsed by, the Australian Government.</p>,
        },
      ]}
    />
  );
}
