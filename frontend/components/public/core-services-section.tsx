import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { SectionHeading } from "@/components/public/section-heading";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { CORE_SERVICES_MOCK } from "@/lib/mock-data/public-content";

export function CoreServicesSection() {
  return (
    <section className="py-14 sm:py-18">
      <Container>
        <SectionHeading
          eyebrow="Practice Areas"
          title="Structured Migration & Education Services"
          description="Clear pathway guidance across skilled, student, employer-sponsored, and review matters. All service descriptions remain draft placeholders pending professional sign-off."
        />

        <div className="mt-8 grid gap-6 md:grid-cols-2">
          {CORE_SERVICES_MOCK.map((service) => (
            <Card key={service.id} className="flex flex-col justify-between">
              <CardHeader>
                <CardTitle>{service.title}</CardTitle>
                <CardDescription className="mt-2">
                  {service.description}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2 border-t border-[var(--hm-border-subtle)] pt-4 text-sm text-[var(--hm-ink-body)]">
                  {service.highlights.map((item) => (
                    <li key={item} className="flex items-center gap-2.5">
                      <Check
                        className="h-4 w-4 shrink-0 text-[var(--hm-gold-deep)]"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-5">
                  <Link
                    href={service.href}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--hm-primary)] hover:text-[var(--hm-gold-deep)]"
                  >
                    <span>Explore {service.title}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </Container>
    </section>
  );
}
