import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { MarnBadge } from "@/components/public/marn-badge";
import { SectionHeading } from "@/components/public/section-heading";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { VISA_PATHWAYS_MOCK } from "@/lib/mock-data/public-content";

export function VisaPathwaysSection() {
  return (
    <section id="visa-pathways" className="py-14 sm:py-18">
      <Container>
        <SectionHeading
          title="Explore Visa Pathways"
          rightSlot={<MarnBadge />}
        />

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {VISA_PATHWAYS_MOCK.map((pathway) => (
            <Card
              key={pathway.id}
              className="flex flex-col justify-between hover:-translate-y-0.5 hover:shadow-[var(--hm-shadow-card-hover)]"
            >
              <CardHeader>
                <CardTitle className="text-[1.4rem]">{pathway.subclass}</CardTitle>
                <p className="mt-1 text-sm font-medium text-[var(--hm-primary)]">
                  {pathway.title}
                </p>
                <CardDescription className="mt-2.5 text-xs">
                  {pathway.summary}
                </CardDescription>
                {pathway.verificationNote && (
                  <p className="mt-2 text-[11px] font-medium text-[var(--hm-warning-fg)]">
                    {pathway.verificationNote}
                  </p>
                )}
              </CardHeader>
              <CardContent className="pt-2">
                <Link
                  href={pathway.href}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--hm-primary)] transition-colors hover:text-[var(--hm-gold-deep)]"
                >
                  <span>Learn More</span>
                  <ArrowUpRight
                    className="h-3.5 w-3.5 text-[var(--hm-gold-deep)]"
                    aria-hidden="true"
                  />
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      </Container>
    </section>
  );
}
