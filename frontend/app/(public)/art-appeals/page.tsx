import type { Metadata } from "next";
import { BookingAside, ContentList, ContentPage, TextLink } from "@/components/public/content-page";

export const metadata: Metadata = {
  title: "ART and appeals",
  description: "Help after a visa refusal or cancellation, including review at the Administrative Review Tribunal (ART).",
};

export default function ArtAppealsPage() {
  return (
    <ContentPage
      title="ART and appeals"
      intro={
        <p>
          If your visa has been refused or cancelled, you may be able to ask the Administrative
          Review Tribunal (ART) to review the decision.
        </p>
      }
      aside={
        <BookingAside
          heading="Received a decision?"
          text="Review deadlines are short. Get in touch as soon as you can, and have your decision letter ready."
        />
      }
      sections={[
        {
          heading: "Act quickly",
          body: (
            <>
              <p>
                Time limits for applying for a review are strict and can be very short. Your
                decision letter says whether the decision can be reviewed and by when. A late
                application usually cannot be accepted.
              </p>
              <p className="rounded-[var(--hm-radius-md)] border-l-4 border-[var(--hm-warning-fg)] bg-[var(--hm-warning-bg)] p-4 text-[var(--hm-ink-body)]">
                If your deadline is close, contact us straight away and say so in your first
                message.
              </p>
            </>
          ),
        },
        {
          heading: "What the ART does",
          body: (
            <p>
              The ART reviews many government decisions, including many visa refusals and
              cancellations. It looks at the decision again and can confirm it, change it or send
              it back to the Department. More information is at{" "}
              <TextLink href="https://www.art.gov.au">art.gov.au</TextLink>.
            </p>
          ),
        },
        {
          heading: "How we help",
          body: (
            <ContentList
              items={[
                "Reading the decision record with you and explaining the reasons given",
                "Checking whether a review is possible and the date it must be lodged by",
                "Preparing your application, submissions and evidence",
                "Explaining other options where a review is not available",
              ]}
            />
          ),
        },
        {
          heading: "What to have ready",
          body: (
            <>
              <ContentList
                items={["Your decision letter", "The decision record, if you received one", "Your visa application details"]}
              />
              <p>
                Please don&apos;t send documents through this website. If you become a client, we
                set up a private account where you upload them securely.
              </p>
            </>
          ),
        },
      ]}
    />
  );
}
