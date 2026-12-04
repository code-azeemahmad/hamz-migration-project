import Link from "next/link";
import { Clock, Mail, MapPin, Phone } from "lucide-react";
import { SectionHeading } from "@/components/public/section-heading";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { BUSINESS_PLACEHOLDER } from "@/lib/mock-data/public-content";
import { formatDualTimezoneInstant } from "@/lib/utilities/timezone";

export function OfficeContactSection() {
  // Deterministic sample slot illustrating IANA PKT <-> Melbourne conversion
  const sampleSlot = formatDualTimezoneInstant(
    new Date("2026-12-14T06:30:00Z")
  );

  return (
    <section className="border-t border-[var(--hm-border-subtle)] bg-white py-14 sm:py-18">
      <Container>
        <SectionHeading
          eyebrow="Melbourne & Cross-Border Support"
          title="Office & Contact Details"
          description="All contact details below are supplied placeholders awaiting owner confirmation (HM-003) before public launch."
          rightSlot={
            <Badge variant="placeholder">Unverified Placeholders</Badge>
          }
        />

        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          <Card className="bg-[var(--hm-bg-subtle)] lg:col-span-7">
            <CardContent className="grid gap-6 p-6 sm:grid-cols-2 sm:p-8">
              <div className="flex items-start gap-3">
                <MapPin
                  className="mt-0.5 h-5 w-5 shrink-0 text-[var(--hm-gold-deep)]"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--hm-ink-muted)]">
                    Melbourne Office (Draft)
                  </p>
                  <p className="mt-1 text-sm font-medium text-[var(--hm-primary)]">
                    {BUSINESS_PLACEHOLDER.officeAddress}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Clock
                  className="mt-0.5 h-5 w-5 shrink-0 text-[var(--hm-gold-deep)]"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--hm-ink-muted)]">
                    Office Hours (Draft)
                  </p>
                  <p className="mt-1 text-sm font-medium text-[var(--hm-primary)]">
                    {BUSINESS_PLACEHOLDER.officeHours}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Phone
                  className="mt-0.5 h-5 w-5 shrink-0 text-[var(--hm-gold-deep)]"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--hm-ink-muted)]">
                    Phone (Draft)
                  </p>
                  <p className="mt-1 text-sm font-medium text-[var(--hm-primary)]">
                    {BUSINESS_PLACEHOLDER.phone}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Mail
                  className="mt-0.5 h-5 w-5 shrink-0 text-[var(--hm-gold-deep)]"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--hm-ink-muted)]">
                    Email (Draft)
                  </p>
                  <p className="mt-1 text-sm font-medium text-[var(--hm-primary)]">
                    {BUSINESS_PLACEHOLDER.email}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-[var(--hm-gold-soft)] bg-white lg:col-span-5">
            <CardContent className="flex h-full flex-col justify-between p-6 sm:p-8">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--hm-gold-deep)]">
                  Dual-Timezone Consultation Preview
                </p>
                <h3 className="mt-2 font-editorial text-xl font-semibold text-[var(--hm-primary)]">
                  Connecting Pakistan &amp; Australia
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[var(--hm-ink-muted)]">
                  Sample IANA slot conversion (Asia/Karachi ↔ Australia/Melbourne
                  with date-specific daylight saving):
                </p>

                <div className="mt-4 rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[var(--hm-ink-body)]">
                      Pakistan ({sampleSlot.karachiZone})
                    </span>
                    <span className="font-semibold text-[var(--hm-primary)]">
                      {sampleSlot.karachiTime}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between border-t border-[var(--hm-border-subtle)] pt-2">
                    <span className="font-medium text-[var(--hm-ink-body)]">
                      Melbourne ({sampleSlot.melbourneZone})
                    </span>
                    <span className="font-semibold text-[var(--hm-primary)]">
                      {sampleSlot.melbourneTime} ({sampleSlot.dayShiftLabel})
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href="/contact"
                  className={buttonVariants({ variant: "primary", size: "md" })}
                >
                  Contact Preview
                </Link>
                <Link
                  href="/book-consultation"
                  className={buttonVariants({ variant: "secondary", size: "md" })}
                >
                  Booking Preview
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </Container>
    </section>
  );
}
