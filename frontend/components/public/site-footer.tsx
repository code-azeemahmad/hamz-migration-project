import Link from "next/link";
import { BrandLogo } from "@/components/public/brand-logo";
import { Container } from "@/components/ui/container";
import { BUSINESS_PLACEHOLDER } from "@/lib/mock-data/public-content";

const linkClass =
  "text-[var(--hm-ink-on-dark)] underline-offset-4 hover:text-white hover:underline";

const SERVICE_LINKS = [
  { label: "Skilled migration", href: "/services#skilled-migration" },
  { label: "Employer sponsored", href: "/services#employer-sponsored" },
  { label: "Partner and family", href: "/services#family" },
  { label: "Study in Australia", href: "/study-in-australia" },
  { label: "ART and appeals", href: "/art-appeals" },
];

const PRACTICE_LINKS = [
  { label: "About", href: "/about" },
  { label: "Book a consultation", href: "/book-consultation" },
  { label: "Visa assessment", href: "/smart-assessment" },
  { label: "Contact", href: "/contact" },
  { label: "Client sign in", href: "/login" },
];

const LEGAL_LINKS = [
  { label: "Privacy", href: "/privacy" },
  { label: "Terms", href: "/terms" },
  { label: "Disclaimer", href: "/disclaimer" },
];

function LinkList({ heading, links }: { heading: string; links: Array<{ label: string; href: string }> }) {
  return (
    <div>
      <h2 className="font-sans text-sm font-semibold text-[var(--hm-gold-soft)]">{heading}</h2>
      <ul className="mt-4 space-y-1 text-sm">
        {links.map((link) => (
          <li key={link.href}>
            <Link href={link.href} className={`${linkClass} inline-flex min-h-8 items-center`}>
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SiteFooter() {
  const b = BUSINESS_PLACEHOLDER;
  return (
    <footer className="hm-on-dark bg-[var(--hm-primary-hover)] text-[var(--hm-ink-on-dark)]">
      <Container className="py-12 lg:py-16">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-4">
            <BrandLogo variant="light" />
            <p className="text-sm leading-relaxed">
              {b.tagline}, from Melbourne. Led by {b.leadConsultantName}, registered migration agent,{" "}
              {b.marnDisplay}.
            </p>
          </div>

          <LinkList heading="Services" links={SERVICE_LINKS} />
          <LinkList heading="Practice" links={PRACTICE_LINKS} />

          <div>
            <h2 className="font-sans text-sm font-semibold text-[var(--hm-gold-soft)]">Contact</h2>
            <address className="mt-4 space-y-2 text-sm not-italic leading-relaxed">
              <p>{b.officeAddress}</p>
              <p>
                <a href={`tel:${b.phone.replace(/\s+/g, "")}`} className={linkClass}>
                  {b.phone}
                </a>
              </p>
              <p>
                <a href={`mailto:${b.email}`} className={linkClass}>
                  {b.email}
                </a>
              </p>
              <p>{b.officeHours}</p>
            </address>
          </div>
        </div>

        <div className="mt-10 space-y-4 border-t border-[var(--hm-primary-soft)] pt-6 text-sm leading-relaxed">
          <p>{b.disclaimerNotice}</p>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <nav aria-label="Legal">
              <ul className="flex flex-wrap gap-x-5 gap-y-1">
                {LEGAL_LINKS.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className={`${linkClass} underline`}>
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <p>
              © {new Date().getFullYear()} {b.businessName} · This website is not yet launched.
            </p>
          </div>
        </div>
      </Container>
    </footer>
  );
}
