import type { Metadata } from "next";
import { ContentList, ContentPage, TextLink } from "@/components/public/content-page";
import { BUSINESS_PLACEHOLDER as b } from "@/lib/mock-data/public-content";

export const metadata: Metadata = {
  title: "Privacy",
  description: "How HAMZ Migration handles personal information (draft).",
};

export default function PrivacyPage() {
  return (
    <ContentPage
      title="Privacy"
      intro={<p>How we collect, use and protect your personal information.</p>}
      draftNote="Draft: this policy has not yet been reviewed by a lawyer and is not in force. It will be replaced by the reviewed policy before the website launches."
      aside={<ContactAside />}
      sections={[
        {
          heading: "What we collect",
          body: (
            <ContentList
              items={[
                "Enquiries and assessments: your name, contact details, and the answers and message you send us.",
                "Consultations: the time you book, how you want to meet, and notes you add.",
                "Your account: your name, email address and sign-in details.",
                "Client work: documents you upload, messages with us and details of your visa matter.",
              ]}
            />
          ),
        },
        {
          heading: "Why we collect it",
          body: (
            <p>
              To answer your enquiry, arrange consultations, give you migration assistance and
              prepare and manage your application.
            </p>
          ),
        },
        {
          heading: "Documents",
          body: (
            <p>
              We never ask for documents through the public website. Clients upload documents in
              their private account, which only they and HAMZ Migration staff can open.
            </p>
          ),
        },
        {
          heading: "Where it is kept",
          body: (
            <p>
              Our systems are designed to store your information in Australia. Sign-in uses a
              cookie that keeps you signed in; we do not use advertising cookies.
            </p>
          ),
        },
        {
          heading: "Who we share it with",
          body: (
            <p>
              We share your information with the Department of Home Affairs, the Administrative
              Review Tribunal or others only when needed for your matter and with your
              agreement, or when the law requires it.
            </p>
          ),
        },
        {
          heading: "Your choices",
          body: (
            <p>
              You can ask to see or correct the information we hold about you. If you have a
              privacy concern, contact us first. You can also contact the Office of the
              Australian Information Commissioner at{" "}
              <TextLink href="https://www.oaic.gov.au">oaic.gov.au</TextLink>.
            </p>
          ),
        },
      ]}
    />
  );
}

function ContactAside() {
  return (
    <div className="rounded-[var(--hm-radius-lg)] border border-[var(--hm-border-subtle)] bg-white p-6">
      <h2 className="font-sans text-base font-semibold text-[var(--hm-ink-body)]">Questions about privacy</h2>
      <p className="mt-2 text-sm text-[var(--hm-ink-body)]">
        Email <TextLink href={`mailto:${b.email}`}>{b.email}</TextLink>
      </p>
    </div>
  );
}
