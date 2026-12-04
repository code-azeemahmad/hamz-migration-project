import { Globe2, LockKeyhole, ShieldCheck } from "lucide-react";
import { Container } from "@/components/ui/container";
import { TRUST_PILLARS_MOCK } from "@/lib/mock-data/public-content";

const PILLAR_ICONS = [ShieldCheck, LockKeyhole, Globe2] as const;

export function TrustCredentialsSection() {
  return (
    <section aria-labelledby="why-heading" className="border-b border-[var(--hm-border-subtle)] bg-white py-12 sm:py-14">
      <Container>
        <h2 id="why-heading" className="sr-only">Why HAMZ Migration</h2>
        <div className="grid gap-8 md:grid-cols-3">
          {TRUST_PILLARS_MOCK.map((pillar, index) => {
            const Icon = PILLAR_ICONS[index] ?? ShieldCheck;
            return (
              <div key={pillar.id} className="flex items-start gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--hm-radius-md)] border border-[var(--hm-gold-soft)] bg-[var(--hm-gold-tint)] text-[var(--hm-primary)]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-editorial text-lg font-semibold text-[var(--hm-primary)]">
                    {pillar.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--hm-ink-body)]">
                    {pillar.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </Container>
    </section>
  );
}
