import * as React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { BUSINESS_PLACEHOLDER } from "@/lib/mock-data/public-content";

export interface ContentSection {
  /** Anchor for deep links, e.g. /services#family. */
  id?: string;
  heading: string;
  body: React.ReactNode;
}

/*
 * Layout for the information and legal pages. Every page shows that its wording is a
 * draft awaiting the owner's (and, for legal pages, a lawyer's) review (ODR-009).
 * Long pages get an "On this page" list so readers can jump to the part they need.
 */
export function ContentPage({
  title,
  intro,
  sections,
  draftNote = "This page is a draft. The wording is awaiting review by the practice.",
  showContents = sections.length > 3,
  aside,
}: {
  title: string;
  intro: React.ReactNode;
  sections: ContentSection[];
  draftNote?: string;
  showContents?: boolean;
  aside?: React.ReactNode;
}) {
  return (
    <article className="py-12 sm:py-16">
      <Container className="max-w-6xl">
        <header className="max-w-3xl">
          <Badge variant="placeholder">Draft — awaiting review</Badge>
          <h1 className="mt-4 font-editorial text-3xl font-semibold tracking-tight text-[var(--hm-primary)] sm:text-4xl">
            {title}
          </h1>
          <div className="mt-4 text-lg leading-relaxed text-[var(--hm-ink-secondary)]">{intro}</div>
          <p className="mt-4 text-sm text-[var(--hm-ink-muted)]">{draftNote}</p>
        </header>

        <div className="mt-10 grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-8">
            {showContents && (
              <nav
                aria-label="On this page"
                className="mb-10 rounded-[var(--hm-radius-lg)] border border-[var(--hm-border-subtle)] bg-white p-5"
              >
                <h2 className="font-sans text-sm font-semibold text-[var(--hm-ink-body)]">On this page</h2>
                <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                  {sections.map((s, i) => (
                    <li key={s.heading}>
                      <a
                        href={`#${s.id ?? `section-${i + 1}`}`}
                        className="inline-flex min-h-8 items-center text-[var(--hm-primary)] underline underline-offset-2 hover:text-[var(--hm-primary-hover)]"
                      >
                        {s.heading}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}

            <div className="space-y-10">
              {sections.map((s, i) => (
                <section key={s.heading} id={s.id ?? `section-${i + 1}`} className="scroll-mt-24">
                  <h2 className="font-editorial text-2xl font-semibold text-[var(--hm-primary)]">{s.heading}</h2>
                  <div className="mt-3 space-y-3 text-base leading-relaxed text-[var(--hm-ink-body)]">
                    {s.body}
                  </div>
                </section>
              ))}
            </div>
          </div>

          <aside className="space-y-4 lg:col-span-4">
            {aside ?? <BookingAside />}
          </aside>
        </div>
      </Container>
    </article>
  );
}

/** Default side panel: talk to the agent. */
export function BookingAside({
  heading = "Talk it through with an agent",
  text = "A consultation is the best way to find out which options fit your situation.",
}: {
  heading?: string;
  text?: string;
}) {
  return (
    <div className="hm-on-dark rounded-[var(--hm-radius-lg)] bg-[var(--hm-primary)] p-6 text-[var(--hm-ink-on-dark)] lg:sticky lg:top-24">
      <h2 className="font-editorial text-xl font-semibold text-white">{heading}</h2>
      <p className="mt-2 text-sm leading-relaxed">{text}</p>
      <p className="mt-3 text-sm">
        {BUSINESS_PLACEHOLDER.leadConsultantName}, {BUSINESS_PLACEHOLDER.marnDisplay}
      </p>
      <div className="mt-5 flex flex-col gap-3">
        <Link href="/book-consultation" className={buttonVariants({ variant: "gold", size: "md" })}>
          Book a consultation
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <Link
          href="/contact"
          className="inline-flex min-h-11 items-center justify-center text-sm font-semibold text-white underline underline-offset-4"
        >
          Or send an enquiry
        </Link>
      </div>
    </div>
  );
}

/** Bulleted list styled for content pages. */
export function ContentList({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 marker:text-[var(--hm-gold-deep)]">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

/** Inline link used inside page copy. */
export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  const external = /^https?:/.test(href);
  return (
    <a
      href={href}
      className="font-semibold text-[var(--hm-primary)] underline underline-offset-2 hover:text-[var(--hm-primary-hover)]"
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {children}
      {external && <span className="sr-only"> (opens in a new tab)</span>}
    </a>
  );
}
