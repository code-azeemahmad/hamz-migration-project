import { SectionHeading } from "@/components/public/section-heading";
import { Container } from "@/components/ui/container";
import { HOW_IT_WORKS_MOCK } from "@/lib/mock-data/public-content";

export function HowItWorksSection() {
  return (
    <section className="border-y border-[var(--hm-border-subtle)] bg-white py-14 sm:py-20">
      <Container>
        <SectionHeading
          eyebrow="How it works"
          title="From first question to decision"
          description="Four steps, with nothing to upload until you are a client."
        />

        <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {HOW_IT_WORKS_MOCK.map((item) => (
            <li
              key={item.stepNumber}
              className="rounded-[var(--hm-radius-lg)] border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-6"
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--hm-primary)] text-sm font-semibold text-[var(--hm-gold-soft)]" aria-hidden="true">
                {item.stepNumber}
              </span>
              <h3 className="mt-4 font-editorial text-lg font-semibold text-[var(--hm-primary)]">
                <span className="sr-only">Step {item.stepNumber}: </span>
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--hm-ink-body)]">
                {item.description}
              </p>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}
