import Link from "next/link";
import { Clock, Mail, MapPin, Phone } from "lucide-react";
import { SectionHeading } from "@/components/public/section-heading";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { BUSINESS_PLACEHOLDER as b } from "@/lib/mock-data/public-content";

const linkClass = "font-medium text-[var(--hm-primary)] underline underline-offset-2 hover:text-[var(--hm-primary-hover)]";

export function OfficeContactSection() {
  const details = [
    { icon: MapPin, label: "Office", value: b.officeAddress },
    { icon: Clock, label: "Office hours", value: b.officeHours },
    {
      icon: Phone,
      label: "Phone",
      value: (
        <a href={`tel:${b.phone.replace(/\s+/g, "")}`} className={linkClass}>
          {b.phone}
        </a>
      ),
    },
    {
      icon: Mail,
      label: "Email",
      value: (
        <a href={`mailto:${b.email}`} className={linkClass}>
          {b.email}
        </a>
      ),
    },
  ];

  return (
    <section className="border-t border-[var(--hm-border-subtle)] bg-white py-14 sm:py-20">
      <Container>
        <SectionHeading eyebrow="Contact" title="Get in touch" description="We work with clients in Australia, Pakistan and elsewhere." />

        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          <Card className="bg-[var(--hm-bg-subtle)] lg:col-span-7">
            <CardContent className="p-6 sm:p-8">
              <dl className="grid gap-6 sm:grid-cols-2">
                {details.map(({ icon: Icon, label, value }) => (
                  <div key={label} className="flex items-start gap-3">
                    <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                    <div>
                      <dt className="text-sm font-semibold text-[var(--hm-ink-muted)]">{label}</dt>
                      <dd className="mt-1 text-base text-[var(--hm-ink-body)]">{value}</dd>
                    </div>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>

          <Card className="bg-white lg:col-span-5">
            <CardContent className="flex h-full flex-col justify-between gap-6 p-6 sm:p-8">
              <div>
                <h3 className="font-editorial text-xl font-semibold text-[var(--hm-primary)]">Have a question first?</h3>
                <p className="mt-2 text-base leading-relaxed text-[var(--hm-ink-body)]">
                  Send us a message and we&apos;ll reply by email. If you already know you&apos;d like
                  advice, you can book a consultation straight away.
                </p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Link href="/contact" className={buttonVariants({ variant: "primary", size: "md" })}>
                  Send an enquiry
                </Link>
                <Link href="/book-consultation" className={buttonVariants({ variant: "secondary", size: "md" })}>
                  Book a consultation
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </Container>
    </section>
  );
}
