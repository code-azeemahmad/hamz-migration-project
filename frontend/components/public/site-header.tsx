"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { BrandLogo } from "@/components/public/brand-logo";
import { MarnBadge } from "@/components/public/marn-badge";
import { Container } from "@/components/ui/container";
import { buttonVariants } from "@/components/ui/button";
import {
  BUSINESS_PLACEHOLDER,
  PUBLIC_NAV_ITEMS,
} from "@/lib/mock-data/public-content";
import { cn } from "@/lib/utilities/cn";

export function SiteHeader() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--hm-border-subtle)] bg-[var(--hm-bg-canvas)]/95 backdrop-blur-sm">
      {/* Subtle owner-verification preview bar */}
      <div className="border-b border-[var(--hm-border-subtle)] bg-[var(--hm-primary)] px-4 py-1.5 text-center text-[11px] text-[var(--hm-ink-on-dark)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <span>
            Local UI Preview · Unverified placeholders only ·{" "}
            <strong className="font-medium text-[var(--hm-gold-soft)]">
              ADR-016: No public uploads
            </strong>
          </span>
          <span className="hidden text-[var(--hm-ink-on-dark)] sm:inline">|</span>
          <span className="inline-flex items-center gap-2">
            <Link
              href="/smart-assessment"
              className="underline decoration-[var(--hm-gold)]/70 underline-offset-2 hover:text-white"
            >
              Assessment
            </Link>
            <Link
              href="/portal"
              className="underline decoration-[var(--hm-gold)]/70 underline-offset-2 hover:text-white"
            >
              Portal Prototype
            </Link>
            <Link
              href="/admin"
              className="underline decoration-[var(--hm-gold)]/70 underline-offset-2 hover:text-white"
            >
              Admin Prototype
            </Link>
          </span>
        </div>
      </div>

      <Container>
        <div className="flex h-16 items-center justify-between gap-4">
          <BrandLogo />

          {/* Desktop Navigation */}
          <nav
            aria-label="Primary Navigation"
            className="hidden items-center gap-7 lg:flex"
          >
            {PUBLIC_NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="text-sm font-medium text-[var(--hm-ink-body)] transition-colors hover:text-[var(--hm-primary)]"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {/* Right Badge & Mobile Trigger */}
          <div className="flex items-center gap-3">
            <MarnBadge compact className="hidden sm:inline-flex" />
            <button
              type="button"
              onClick={() => setMobileMenuOpen((open) => !open)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-[var(--hm-border-subtle)] bg-white text-[var(--hm-primary)] lg:hidden"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        <div
          id="mobile-nav-drawer"
          className={cn(
            "border-t border-[var(--hm-border-subtle)] py-4 lg:hidden",
            mobileMenuOpen ? "block" : "hidden"
          )}
        >
          <nav aria-label="Mobile Navigation" className="flex flex-col gap-2">
            {PUBLIC_NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md px-3 py-2 text-sm font-medium text-[var(--hm-primary)] hover:bg-white"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="mt-4 flex flex-col gap-3 border-t border-[var(--hm-border-subtle)] pt-4">
            <MarnBadge className="w-fit" />
            <Link
              href="/book-consultation"
              onClick={() => setMobileMenuOpen(false)}
              className={buttonVariants({ variant: "primary", size: "md" })}
            >
              Book Consultation
            </Link>
            <p className="text-[11px] text-[var(--hm-ink-muted)]">
              {BUSINESS_PLACEHOLDER.verificationBadge}
            </p>
          </div>
        </div>
      </Container>
    </header>
  );
}
