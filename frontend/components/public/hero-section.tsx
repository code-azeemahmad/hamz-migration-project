import Link from "next/link";
import { AustraliaMapMotif } from "@/components/public/australia-map-motif";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { cn } from "@/lib/utilities/cn";

export function HeroSection() {
  return (
    <section className="relative overflow-hidden border-b border-[var(--hm-border-subtle)] bg-gradient-to-b from-[var(--hm-bg-canvas)] to-[var(--hm-bg-subtle)] py-12 sm:py-16 lg:py-20">
      <Container>
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left Headline & CTAs */}
          <div className="min-w-0 lg:col-span-6">
            <h1 className="font-editorial text-[2rem] font-semibold leading-[1.14] tracking-tight text-[var(--hm-primary)] sm:text-5xl lg:text-[3.35rem]">
              Trusted{" "}
              <span className="relative inline-block max-w-full">
                Australian Visa
                <svg
                  viewBox="0 0 220 12"
                  fill="none"
                  aria-hidden="true"
                  className="absolute -bottom-1 left-0 w-full text-[var(--hm-gold)]"
                >
                  <path
                    d="M2 8.5C58 3.2 146 2.5 218 7.5"
                    stroke="currentColor"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />
                </svg>
              </span>{" "}
              <br className="hidden sm:inline" />
              &amp;{" "}
              <span className="relative inline-block max-w-full">
                Migration Pathways
                <svg
                  viewBox="0 0 260 12"
                  fill="none"
                  aria-hidden="true"
                  className="absolute -bottom-1 left-0 w-full text-[var(--hm-gold-soft)]"
                >
                  <path
                    d="M3 9C75 3.8 182 3.2 257 8"
                    stroke="currentColor"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-[var(--hm-ink-body)] sm:text-lg">
              Navigate your journey with Registered Migration Agents. Tailored
              strategies for work, study, and permanent residency.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4 sm:gap-5">
              <Link
                href="/book-consultation"
                className={cn(
                  buttonVariants({ variant: "primary", size: "lg" }),
                  "px-6 sm:px-7"
                )}
              >
                Book Consultation
              </Link>
              <Link
                href="/#visa-pathways"
                className={cn(
                  buttonVariants({ variant: "link", size: "lg" }),
                  "text-base font-medium"
                )}
              >
                View Visa Options
              </Link>
            </div>

            <p className="mt-5 text-xs text-[var(--hm-ink-muted)]">
              Preview only: Consultation scheduling (ADR-004) and business copy
              (HM-003) are pending owner approval.
            </p>
          </div>

          {/* Right Australia Map Visual Motif */}
          <div className="min-w-0 lg:col-span-6">
            <AustraliaMapMotif />
          </div>
        </div>
      </Container>
    </section>
  );
}
