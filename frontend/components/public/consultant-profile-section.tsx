import Image from "next/image";
import Link from "next/link";
import { MarnBadge } from "@/components/public/marn-badge";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { BUSINESS_PLACEHOLDER } from "@/lib/mock-data/public-content";

export function ConsultantProfileSection() {
  return (
    <section className="py-14 sm:py-18">
      <Container>
        <Card className="overflow-hidden border-[var(--hm-border-strong)] bg-white">
          <CardContent className="grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-12">
            <div className="flex flex-col items-center justify-center rounded-xl border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-8 text-center lg:col-span-4">
              <div className="relative h-40 w-40 overflow-hidden rounded-full border-2 border-[var(--hm-gold-soft)] bg-[var(--hm-primary)]">
                <Image
                  src={BUSINESS_PLACEHOLDER.leadConsultantPhoto.src}
                  alt={BUSINESS_PLACEHOLDER.leadConsultantPhoto.alt}
                  width={BUSINESS_PLACEHOLDER.leadConsultantPhoto.width}
                  height={BUSINESS_PLACEHOLDER.leadConsultantPhoto.height}
                  sizes="160px"
                  className="h-full w-full object-cover object-top"
                />
              </div>
              <p className="mt-4 font-editorial text-xl font-semibold text-[var(--hm-primary)]">
                {BUSINESS_PLACEHOLDER.leadConsultantName}
              </p>
              <p className="mt-1 text-xs text-[var(--hm-ink-muted)]">
                {BUSINESS_PLACEHOLDER.leadConsultantTitle}
              </p>
              <div className="mt-4">
                <MarnBadge compact />
              </div>
            </div>

            <div className="lg:col-span-8">
              <Badge variant="placeholder">
                {BUSINESS_PLACEHOLDER.verificationBadge}
              </Badge>
              <h2 className="mt-3 font-editorial text-2xl font-semibold text-[var(--hm-primary)] sm:text-3xl">
                Lead Registered Migration Agent Profile
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--hm-ink-body)] sm:text-base">
                {BUSINESS_PLACEHOLDER.leadConsultantBio}
              </p>

              <div className="mt-5 flex flex-wrap gap-2">
                {BUSINESS_PLACEHOLDER.specialties.map((item) => (
                  <Badge key={item} variant="gold">
                    {item}
                  </Badge>
                ))}
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href="/about"
                  className={buttonVariants({ variant: "secondary", size: "md" })}
                >
                  About the Practice
                </Link>
                <Link
                  href="/book-consultation"
                  className={buttonVariants({ variant: "primary", size: "md" })}
                >
                  Preview Consultation Booking
                </Link>
              </div>
            </div>
          </CardContent>
        </Card>
      </Container>
    </section>
  );
}
