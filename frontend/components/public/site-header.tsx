"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { BrandLogo } from "@/components/public/brand-logo";
import { Container } from "@/components/ui/container";
import { buttonVariants } from "@/components/ui/button";
import { PUBLIC_NAV_ITEMS } from "@/lib/mock-data/public-content";
import { cn } from "@/lib/utilities/cn";

function isCurrent(pathname: string | null, href: string) {
  return pathname === href || (href !== "/" && pathname?.startsWith(`${href}/`));
}

/*
 * Site header. Below xl the navigation collapses into a disclosure menu (WAI-ARIA
 * disclosure pattern): the button reports aria-expanded, Escape closes the menu and
 * returns focus to the button, and choosing a link closes it.
 */
export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    }
    // Close when the window grows to the desktop layout, where the menu is not shown.
    const desktop = window.matchMedia?.("(min-width: 1280px)");
    const onDesktop = () => desktop?.matches && setOpen(false);
    document.addEventListener("keydown", onKeyDown);
    desktop?.addEventListener?.("change", onDesktop);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      desktop?.removeEventListener?.("change", onDesktop);
    };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--hm-border-subtle)] bg-[var(--hm-bg-canvas)]/95 backdrop-blur-sm">
      <Container>
        <div className="flex h-16 items-center justify-between gap-4">
          <BrandLogo />

          <nav aria-label="Main" className="hidden xl:block">
            <ul className="flex items-center gap-7">
              {PUBLIC_NAV_ITEMS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={isCurrent(pathname, item.href) ? "page" : undefined}
                    className="py-2 text-sm font-medium text-[var(--hm-ink-body)] underline-offset-8 hover:text-[var(--hm-primary)] hover:underline aria-[current=page]:text-[var(--hm-primary)] aria-[current=page]:underline aria-[current=page]:decoration-[var(--hm-gold)] aria-[current=page]:decoration-2"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/login"
              className={cn(buttonVariants({ variant: "ghost", size: "md" }), "hidden sm:inline-flex")}
            >
              Sign in
            </Link>
            <Link
              href="/book-consultation"
              className={cn(buttonVariants({ variant: "primary", size: "md" }), "hidden sm:inline-flex")}
            >
              Book a consultation
            </Link>
            <button
              ref={toggleRef}
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--hm-radius-md)] border border-[var(--hm-border-strong)] bg-white text-[var(--hm-primary)] xl:hidden"
              aria-expanded={open}
              aria-controls="site-menu"
              aria-label={open ? "Close navigation menu" : "Open navigation menu"}
            >
              {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
        </div>

        <div
          id="site-menu"
          hidden={!open}
          className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-[var(--hm-border-subtle)] py-4 xl:hidden"
        >
          <nav aria-label="Main">
            <ul className="flex flex-col">
              {PUBLIC_NAV_ITEMS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={close}
                    aria-current={isCurrent(pathname, item.href) ? "page" : undefined}
                    className="flex min-h-12 items-center rounded-[var(--hm-radius-md)] px-3 text-base font-medium text-[var(--hm-ink-body)] hover:bg-white aria-[current=page]:bg-[var(--hm-sage)] aria-[current=page]:text-[var(--hm-primary)]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="mt-4 flex flex-col gap-3 border-t border-[var(--hm-border-subtle)] pt-4 sm:hidden">
            <Link href="/book-consultation" onClick={close} className={buttonVariants({ variant: "primary", size: "lg" })}>
              Book a consultation
            </Link>
            <Link href="/login" onClick={close} className={buttonVariants({ variant: "secondary", size: "lg" })}>
              Sign in
            </Link>
          </div>
        </div>
      </Container>
    </header>
  );
}
