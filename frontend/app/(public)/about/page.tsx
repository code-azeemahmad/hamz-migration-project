import type { Metadata } from "next";
import Image from "next/image";
import { ContentList, ContentPage, TextLink } from "@/components/public/content-page";
import { BUSINESS_PLACEHOLDER as b } from "@/lib/mock-data/public-content";

export const metadata: Metadata = {
  title: "About",
  description: `${b.leadConsultantName}, registered migration agent (${b.marnDisplay}), Melbourne.`,
};

export default function AboutPage() {
  return (
    <ContentPage
      title="About HAMZ Migration"
      intro={<p>{b.tagline}, based in Melbourne, for clients in Australia and overseas.</p>}
      sections={[
        {
          heading: "Your migration agent",
          body: (
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
              <div className="h-32 w-32 shrink-0 overflow-hidden rounded-full border-2 border-[var(--hm-gold-soft)] bg-[var(--hm-primary)]">
                <Image
                  src={b.leadConsultantPhoto.src}
                  alt={b.leadConsultantPhoto.alt}
                  width={b.leadConsultantPhoto.width}
                  height={b.leadConsultantPhoto.height}
                  sizes="128px"
                  className="h-full w-full object-cover object-top"
                />
              </div>
              <div className="space-y-3">
                <p className="font-semibold">
                  {b.leadConsultantName} · {b.leadConsultantTitle} · {b.marnDisplay}
                </p>
                <p>{b.leadConsultantBio}</p>
              </div>
            </div>
          ),
        },
        {
          heading: "What we help with",
          body: <ContentList items={b.specialties} />,
        },
        {
          heading: "Registration",
          body: (
            <p>
              Registered migration agents in Australia are registered with the Office of the
              Migration Agents Registration Authority (OMARA) and must follow the Code of
              Conduct for registered migration agents. You can check any agent&apos;s
              registration at <TextLink href="https://www.mara.gov.au">mara.gov.au</TextLink>.
            </p>
          ),
        },
        {
          heading: "Office",
          body: (
            <address className="not-italic">
              {b.officeAddress}
              <br />
              {b.officeHours}
            </address>
          ),
        },
      ]}
      showContents={false}
    />
  );
}
