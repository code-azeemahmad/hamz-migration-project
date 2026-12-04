import Link from "next/link";
import { ArrowRight, ClipboardCheck } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";

export function AssessmentCtaSection() {
  return (
    <section className="pb-14 sm:pb-18">
      <Container>
        <div className="relative overflow-hidden rounded-2xl border border-[var(--hm-gold)]/40 bg-[var(--hm-primary)] px-6 py-10 text-white shadow-lg sm:px-12 sm:py-12">
          <div className="grid items-center gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--hm-gold)]/40 bg-white/5 px-3 py-1 text-xs font-medium text-[var(--hm-gold-soft)]">
                <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Guided Intake · Non-Automated Review</span>
              </div>
              <h2 className="mt-4 font-editorial text-2xl font-semibold text-white sm:text-3xl">
                Unsure Which Australian Visa Pathway Fits Your Situation?
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--hm-ink-on-dark)] sm:text-base">
                Complete a structured Smart Assessment questionnaire to help
                prepare your consultation enquiry for professional review. It
                does not provide automated visa eligibility decisions or legal
                guarantees.
              </p>
            </div>

            <div className="flex flex-wrap gap-3 lg:col-span-4 lg:justify-end">
              <Link
                href="/smart-assessment"
                className={buttonVariants({ variant: "gold", size: "lg" })}
              >
                <span>Start Smart Assessment</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
