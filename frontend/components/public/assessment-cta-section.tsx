import Link from "next/link";
import { ArrowRight, ClipboardCheck } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";

export function AssessmentCtaSection() {
  return (
    <section className="py-14 sm:py-20">
      <Container>
        <div className="hm-on-dark relative overflow-hidden rounded-[var(--hm-radius-lg)] bg-[var(--hm-primary)] px-6 py-10 text-white sm:px-12 sm:py-12">
          <div className="grid items-center gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--hm-gold)]/40 bg-white/5 px-3 py-1 text-sm font-medium text-[var(--hm-gold-soft)]">
                <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>No documents needed</span>
              </div>
              <h2 className="mt-4 font-editorial text-2xl font-semibold text-white sm:text-3xl">
                Not sure which visa fits?
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--hm-ink-on-dark)] sm:text-base">
                Answer a few questions about your goals and background. Your
                agent reads your answers before getting back to you. It is not
                an automatic eligibility decision.
              </p>
            </div>

            <div className="flex flex-wrap gap-3 lg:col-span-4 lg:justify-end">
              <Link
                href="/smart-assessment"
                className={buttonVariants({ variant: "gold", size: "lg" })}
              >
                <span>Start the assessment</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
