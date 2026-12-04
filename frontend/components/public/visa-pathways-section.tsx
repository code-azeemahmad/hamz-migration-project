import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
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
    <section id="visa-pathways" className="py-14 sm:py-20">
      <Container>
        <SectionHeading
          eyebrow="Common visas"
          title="Visas we often help with"
          description="General information only. We confirm what applies to you in a consultation."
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
                <CardDescription className="mt-2.5 text-sm">
                  {pathway.summary}
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-2">
                <Link
                  href={pathway.href}
                  className="inline-flex min-h-8 items-center gap-1 text-sm font-semibold text-[var(--hm-primary)] transition-colors hover:text-[var(--hm-gold-deep)]"
                >
                  <span>
                    Learn more<span className="sr-only"> about the {pathway.title}</span>
                  </span>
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
