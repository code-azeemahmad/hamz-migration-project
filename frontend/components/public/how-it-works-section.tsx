import { SectionHeading } from "@/components/public/section-heading";
import { Container } from "@/components/ui/container";
import { HOW_IT_WORKS_MOCK } from "@/lib/mock-data/public-content";

export function HowItWorksSection() {
  return (
    <section className="border-y border-[var(--hm-border-subtle)] bg-white py-14 sm:py-18">
      <Container>
        <SectionHeading
          eyebrow="Client Journey"
          title="How Your Consultation & Case Workflow Operates"
          description="Designed around clear trust boundaries: public enquiries never collect sensitive passport documents, and private files are handled exclusively inside your authenticated portal."
        />

        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {HOW_IT_WORKS_MOCK.map((item) => (
            <div
              key={item.stepNumber}
              className="rounded-xl border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-6"
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--hm-primary)] text-xs font-semibold text-[var(--hm-gold-soft)]">
                {item.stepNumber}
              </span>
              <h3 className="mt-4 font-editorial text-lg font-semibold text-[var(--hm-primary)]">
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--hm-ink-body)]">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}
