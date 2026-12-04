"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { Home, LogOut, Menu, X, type LucideIcon } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { BrandLogo } from "@/components/public/brand-logo";
import { cn } from "@/lib/utilities/cn";

export interface WorkspaceNavItem<T extends string> {
  id: T;
  label: string;
  icon: LucideIcon;
  /** Items waiting for the user; shown as a number and read out with `countLabel`. */
  count?: number;
  countLabel?: string;
}

interface WorkspaceShellProps<T extends string> {
  variant: "portal" | "staff";
  title: string;
  navLabel: string;
  items: WorkspaceNavItem<T>[];
  active: T;
  onSelect: (id: T) => void;
  /** Link for each section, so sections can be opened in a new tab or bookmarked. */
  hrefFor: (id: T) => string;
  children: ReactNode;
}

/*
 * Shared frame for the client portal and the staff workspace.
 * - Desktop (lg and up): fixed sidebar.
 * - Smaller screens: a top bar with a menu button that opens the same navigation in a
 *   modal drawer (native <dialog>: focus is kept inside, the page behind is inert,
 *   Escape closes it, and focus returns to the menu button).
 * - Each section's h1 receives focus after navigation, so screen-reader and keyboard
 *   users start at the new content.
 */
export function WorkspaceShell<T extends string>({
  variant,
  title,
  navLabel,
  items,
  active,
  onSelect,
  hrefFor,
  children,
}: WorkspaceShellProps<T>) {
  const staff = variant === "staff";
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLDialogElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const shownSection = useRef(active);

  useEffect(() => {
    const dialog = drawerRef.current;
    if (!dialog) return;
    if (drawerOpen && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    } else if (!drawerOpen && dialog.open) {
      if (typeof dialog.close === "function") dialog.close();
      else dialog.removeAttribute("open");
    }
  }, [drawerOpen]);

  // Move focus to the new section's heading (not on first load).
  useEffect(() => {
    if (shownSection.current === active) return;
    shownSection.current = active;
    const heading = mainRef.current?.querySelector("h1");
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus();
    }
    window.scrollTo?.({ top: 0 });
  }, [active]);

  const closeDrawer = (returnFocus: boolean) => {
    setDrawerOpen(false);
    if (returnFocus) menuButtonRef.current?.focus();
  };

  const select = (id: T) => {
    if (drawerOpen) setDrawerOpen(false);
    onSelect(id);
  };

  const activeLabel = items.find((i) => i.id === active)?.label;

  return (
    <div className="min-h-screen bg-[var(--hm-bg-canvas)]">
      <a href="#workspace-main" className="hm-skip-link">
        Skip to main content
      </a>

      {/* Top bar below lg */}
      <header
        className={cn(
          "sticky top-0 z-30 flex h-14 items-center gap-3 border-b px-4 lg:hidden",
          staff
            ? "hm-on-dark border-[var(--hm-primary-soft)] bg-[var(--hm-primary-hover)] text-white"
            : "border-[var(--hm-border-subtle)] bg-white"
        )}
      >
        <button
          ref={menuButtonRef}
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={drawerOpen}
          className={cn(
            "inline-flex h-11 w-11 items-center justify-center rounded-[var(--hm-radius-md)] border",
            staff ? "border-[var(--hm-primary-soft)] text-white" : "border-[var(--hm-border-strong)] text-[var(--hm-primary)]"
          )}
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
          <span className="sr-only">Open menu</span>
        </button>
        <div className="min-w-0">
          <p className={cn("text-xs font-semibold", staff ? "text-[var(--hm-gold-soft)]" : "text-[var(--hm-gold-deep)]")}>
            {title}
          </p>
          <p className="truncate text-sm font-semibold">{activeLabel}</p>
        </div>
      </header>

      <div className="lg:grid lg:grid-cols-[16rem_1fr]">
        <aside
          className={cn(
            "sticky top-0 hidden h-screen flex-col justify-between overflow-y-auto p-5 lg:flex",
            staff ? "hm-on-dark bg-[var(--hm-primary-hover)] text-white" : "border-r border-[var(--hm-border-subtle)] bg-white"
          )}
        >
          <SidebarContent
            staff={staff}
            title={title}
            navLabel={navLabel}
            items={items}
            active={active}
            hrefFor={hrefFor}
            onSelect={select}
          />
        </aside>

        <main
          id="workspace-main"
          ref={mainRef}
          tabIndex={-1}
          className="min-w-0 space-y-6 p-4 focus:outline-none sm:p-8"
        >
          {children}
        </main>
      </div>

      {/* Drawer below lg */}
      <dialog
        ref={drawerRef}
        aria-label={`${title} menu`}
        onCancel={(e) => {
          e.preventDefault();
          closeDrawer(true);
        }}
        onClick={(e) => {
          // A click on the backdrop (the dialog itself, outside the panel) closes it.
          if (e.target === drawerRef.current) closeDrawer(true);
        }}
        className={cn(
          "m-0 h-dvh max-h-none w-[min(20rem,85vw)] p-0 backdrop:bg-[rgba(16,44,37,0.45)] lg:hidden",
          staff ? "hm-on-dark bg-[var(--hm-primary-hover)] text-white" : "bg-white text-[var(--hm-ink-body)]"
        )}
      >
        {drawerOpen && (
          <div className="flex h-full flex-col justify-between overflow-y-auto p-5">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => closeDrawer(true)}
                className={cn(
                  "inline-flex h-11 w-11 items-center justify-center rounded-[var(--hm-radius-md)]",
                  staff ? "text-white hover:bg-white/10" : "text-[var(--hm-primary)] hover:bg-[var(--hm-bg-subtle)]"
                )}
              >
                <X className="h-5 w-5" aria-hidden="true" />
                <span className="sr-only">Close menu</span>
              </button>
            </div>
            <SidebarContent
              staff={staff}
              title={title}
              navLabel={navLabel}
              items={items}
              active={active}
              hrefFor={hrefFor}
              onSelect={select}
            />
          </div>
        )}
      </dialog>
    </div>
  );
}

function SidebarContent<T extends string>({
  staff,
  title,
  navLabel,
  items,
  active,
  hrefFor,
  onSelect,
}: {
  staff: boolean;
  title: string;
  navLabel: string;
  items: WorkspaceNavItem<T>[];
  active: T;
  hrefFor: (id: T) => string;
  onSelect: (id: T) => void;
}) {
  const { user, roles, logout } = useAuth();

  const onLinkClick = (e: MouseEvent<HTMLAnchorElement>, id: T) => {
    // Let the browser handle new-tab and new-window clicks.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onSelect(id);
  };

  return (
    <>
      <div className="flex flex-1 flex-col">
        <div className={cn("border-b pb-4", staff ? "border-[var(--hm-primary-soft)]" : "border-[var(--hm-border-subtle)]")}>
          <BrandLogo variant={staff ? "light" : undefined} />
          <p className={cn("mt-2 text-sm font-semibold", staff ? "text-[var(--hm-gold-soft)]" : "text-[var(--hm-gold-deep)]")}>
            {title}
          </p>
        </div>
        <nav aria-label={navLabel} className="mt-4">
          <ul className="space-y-1">
            {items.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === active;
              const showCount = item.count !== undefined && item.count > 0;
              return (
                <li key={item.id}>
                  <a
                    href={hrefFor(item.id)}
                    onClick={(e) => onLinkClick(e, item.id)}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 w-full items-center justify-between gap-2 rounded-[var(--hm-radius-md)] px-3 text-sm font-medium transition-colors",
                      staff
                        ? isActive
                          ? "bg-white/15 text-white shadow-[inset_3px_0_0_var(--hm-gold-soft)]"
                          : "text-[var(--hm-ink-on-dark)] hover:bg-white/10 hover:text-white"
                        : isActive
                          ? "bg-[var(--hm-primary)] text-white"
                          : "text-[var(--hm-ink-body)] hover:bg-[var(--hm-bg-subtle)]"
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {item.label}
                    </span>
                    {showCount && (
                      <span
                        className={cn(
                          "min-w-6 rounded-full px-2 py-0.5 text-center text-xs font-semibold",
                          staff || isActive
                            ? "bg-[var(--hm-gold-soft)] text-[var(--hm-primary-hover)]"
                            : "bg-[var(--hm-primary)] text-white"
                        )}
                      >
                        <span aria-hidden="true">{item.count}</span>
                        <span className="sr-only">
                          , {item.count} {item.countLabel ?? "new"}
                        </span>
                      </span>
                    )}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <div className={cn("mt-6 space-y-2 border-t pt-4 text-sm", staff ? "border-[var(--hm-primary-soft)]" : "border-[var(--hm-border-subtle)]")}>
        {user && (
          <div className="px-3 pb-1">
            <p className={cn("font-semibold", staff ? "text-white" : "text-[var(--hm-ink-body)]")}>{user.full_name}</p>
            <p className={cn("break-all", staff ? "text-[var(--hm-ink-on-dark)]" : "text-[var(--hm-ink-muted)]")}>{user.email}</p>
            {staff && roles.length > 0 && (
              <p className="mt-1 text-[var(--hm-gold-soft)]">
                {roles.map((r) => r.replace(/_/g, " ")).join(", ")}
              </p>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={() => void logout()}
          className={cn(
            "flex min-h-11 w-full items-center gap-2 rounded-[var(--hm-radius-md)] px-3 font-medium",
            staff ? "text-[var(--hm-ink-on-dark)] hover:bg-white/10 hover:text-white" : "text-[var(--hm-ink-body)] hover:bg-[var(--hm-bg-subtle)]"
          )}
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign out
        </button>
        <Link
          href="/"
          className={cn(
            "flex min-h-11 items-center gap-2 rounded-[var(--hm-radius-md)] px-3 font-medium",
            staff ? "text-[var(--hm-ink-on-dark)] hover:bg-white/10 hover:text-white" : "text-[var(--hm-ink-body)] hover:bg-[var(--hm-bg-subtle)]"
          )}
        >
          <Home className="h-4 w-4" aria-hidden="true" />
          Public website
        </Link>
      </div>
    </>
  );
}
