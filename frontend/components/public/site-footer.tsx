import Link from "next/link";
import { BrandLogo } from "@/components/public/brand-logo";
import { Container } from "@/components/ui/container";
import { BUSINESS_PLACEHOLDER } from "@/lib/mock-data/public-content";

export function SiteFooter() {
  return (
    <footer className="border-t border-[var(--hm-primary-soft)] bg-[var(--hm-primary)] text-[var(--hm-ink-on-dark)]">
      <Container className="py-12 lg:py-16">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-4">
            <BrandLogo variant="light" />
            <p className="text-xs leading-relaxed text-[var(--hm-ink-on-dark)]">
              Australian visa and migration consultancy platform preview. All
              business, MARN, and legal copy displayed here uses unverified
              placeholders pending owner sign-off.
            </p>
            <div className="inline-flex items-center gap-2 rounded border border-[var(--hm-gold)]/40 bg-white/5 px-3 py-1.5 text-xs text-[var(--hm-gold-soft)]">
              <span>{BUSINESS_PLACEHOLDER.marnDisplay}</span>
              <span>·</span>
              <span>Pending Verification</span>
            </div>
          </div>

          <div>
            <h3 className="font-sans text-xs font-semibold uppercase tracking-wider text-[var(--hm-gold-soft)]">
              Navigation
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link href="/" className="hover:text-white">
                  Home
                </Link>
              </li>
              <li>
                <Link href="/about" className="hover:text-white">
                  About Us
                </Link>
              </li>
              <li>
                <Link href="/smart-assessment" className="hover:text-white">
                  Smart Assessment
                </Link>
              </li>
              <li>
                <Link href="/book-consultation" className="hover:text-white">
                  Book Consultation
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-white">
                  Contact
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-sans text-xs font-semibold uppercase tracking-wider text-[var(--hm-gold-soft)]">
              Migration Services
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link href="/services" className="hover:text-white">
                  Skilled Migration (189 / 190)
                </Link>
              </li>
              <li>
                <Link href="/study-in-australia" className="hover:text-white">
                  Study in Australia (Subclass 500)
                </Link>
              </li>
              <li>
                <Link href="/services#employer-sponsored" className="hover:text-white">
                  Employer Sponsored (Subclass 482)
                </Link>
              </li>
              <li>
                <Link href="/art-appeals" className="hover:text-white">
                  ART &amp; Appeals
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-sans text-xs font-semibold uppercase tracking-wider text-[var(--hm-gold-soft)]">
              Office &amp; Legal (Placeholders)
            </h3>
            <ul className="mt-4 space-y-2 text-xs leading-relaxed text-[var(--hm-ink-on-dark)]">
              <li>{BUSINESS_PLACEHOLDER.officeAddress}</li>
              <li>Phone: {BUSINESS_PLACEHOLDER.phone}</li>
              <li>Email: {BUSINESS_PLACEHOLDER.email}</li>
              <li>Hours: {BUSINESS_PLACEHOLDER.officeHours}</li>
            </ul>
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--hm-ink-on-dark)]">
              <Link href="/privacy" className="underline underline-offset-4 hover:text-white">
                Privacy Policy (Draft)
              </Link>
              <Link href="/terms" className="underline underline-offset-4 hover:text-white">
                Terms (Draft)
              </Link>
              <Link href="/disclaimer" className="underline underline-offset-4 hover:text-white">
                Disclaimer (Draft)
              </Link>
              <Link href="/portal" className="underline underline-offset-4 text-[var(--hm-gold-soft)] hover:text-white">
                Applicant Portal Demo
              </Link>
              <Link href="/admin" className="underline underline-offset-4 text-[var(--hm-gold-soft)] hover:text-white">
                Admin Demo
              </Link>
            </div>
          </div>
        </div>

        <div className="mt-10 border-t border-white/10 pt-6 text-xs leading-relaxed text-[var(--hm-ink-on-dark)]">
          <p>{BUSINESS_PLACEHOLDER.disclaimerNotice}</p>
        </div>
      </Container>
    </footer>
  );
}
