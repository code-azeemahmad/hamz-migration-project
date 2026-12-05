import Link from "next/link";
import { ConsultantHeroCard } from "@/components/public/consultant-hero-card";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { BUSINESS_PLACEHOLDER } from "@/lib/mock-data/public-content";

export function HeroSection() {
  return (
    <section className="relative overflow-hidden border-b border-[var(--hm-border-subtle)] bg-gradient-to-b from-[var(--hm-bg-canvas)] to-[var(--hm-bg-subtle)] py-12 sm:py-16 lg:py-20">
      <Container>
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="min-w-0 lg:col-span-6">
            <p className="text-sm font-semibold text-[var(--hm-gold-deep)]">
              Registered migration agent · {BUSINESS_PLACEHOLDER.marnDisplay} · Melbourne
            </p>
            <h1 className="mt-4 font-editorial text-[2.25rem] font-semibold leading-[1.12] tracking-tight text-[var(--hm-primary)] sm:text-5xl lg:text-[3.25rem]">
              Guidance for your{" "}
              <span className="underline decoration-[var(--hm-gold)] decoration-[3px] underline-offset-[0.18em]">
                Australian visa
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-[var(--hm-ink-secondary)]">
              HAMZ Migration helps students, skilled workers, families and people facing a
              refusal understand their options and apply with care. Meet online, by phone or in
              Melbourne.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <Link href="/book-consultation" className={buttonVariants({ variant: "primary", size: "lg" })}>
                Book a consultation
              </Link>
              <Link href="/smart-assessment" className={buttonVariants({ variant: "secondary", size: "lg" })}>
                Start the visa assessment
              </Link>
            </div>
            <p className="mt-5 text-sm text-[var(--hm-ink-muted)]">
              Times are shown in both Pakistan and Melbourne time.
            </p>
          </div>

          <div className="min-w-0 lg:col-span-6">
            <ConsultantHeroCard />
          </div>
        </div>
      </Container>
    </section>
  );
}
