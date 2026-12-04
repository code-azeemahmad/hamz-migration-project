"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Home, LogOut, type LucideIcon } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { BrandLogo } from "@/components/public/brand-logo";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utilities/cn";

export interface WorkspaceNavItem<T extends string> {
  id: T;
  label: string;
  icon: LucideIcon;
  count?: number;
}

interface WorkspaceShellProps<T extends string> {
  variant: "portal" | "staff";
  title: string;
  navLabel: string;
  items: WorkspaceNavItem<T>[];
  active: T;
  onSelect: (id: T) => void;
  children: ReactNode;
}

export function WorkspaceShell<T extends string>({
  variant,
  title,
  navLabel,
  items,
  active,
  onSelect,
  children,
}: WorkspaceShellProps<T>) {
  const { user, roles, logout } = useAuth();
  const staff = variant === "staff";

  return (
    <div className="min-h-screen bg-[var(--hm-bg-canvas)] lg:grid lg:grid-cols-[16rem_1fr]">
      <aside
        className={cn(
          "flex flex-col justify-between p-5 lg:min-h-screen",
          staff ? "bg-[var(--hm-primary)] text-white" : "border-r border-[var(--hm-border-subtle)] bg-white"
        )}
      >
        <div>
          <div className={cn("border-b pb-4", staff ? "border-white/10" : "border-[var(--hm-border-subtle)]")}>
            <BrandLogo variant={staff ? "light" : undefined} />
            <p
              className={cn(
                "mt-2 text-[11px] font-semibold uppercase tracking-wider",
                staff ? "text-[var(--hm-gold-soft)]" : "text-[var(--hm-gold-deep)]"
              )}
            >
              {title}
            </p>
          </div>
          <nav aria-label={navLabel} className="mt-4 flex gap-1 overflow-x-auto lg:block lg:space-y-1">
            {items.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === active;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex w-full shrink-0 items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors",
                    staff
                      ? isActive
                        ? "bg-white/15 text-white ring-1 ring-[var(--hm-gold)]/50"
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
                  {item.count !== undefined && item.count > 0 && (
                    <span
                      className="rounded-full bg-[var(--hm-gold)] px-2 py-0.5 text-[10px] font-semibold text-[var(--hm-primary)]"
                      aria-label={`${item.count} pending`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className={cn("mt-6 space-y-3 border-t pt-4 text-xs", staff ? "border-white/10" : "border-[var(--hm-border-subtle)]")}>
          {user && (
            <div>
              <p className={cn("font-semibold", staff ? "text-white" : "text-[var(--hm-primary)]")}>
                {user.full_name}
              </p>
              <p className={staff ? "text-[var(--hm-ink-on-dark)]" : "text-[var(--hm-ink-muted)]"}>{user.email}</p>
              {staff && roles.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {roles.map((r) => (
                    <Badge key={r} variant="gold" className="text-[10px]">
                      {r.replace(/_/g, " ")}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={() => void logout()}
            className={cn(
              "flex w-full items-center gap-2 rounded-md px-3 py-2 font-medium",
              staff ? "text-[var(--hm-ink-on-dark)] hover:bg-white/10" : "text-[var(--hm-danger-fg)] hover:bg-[var(--hm-danger-bg)]"
            )}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign out
          </button>
          <Link
            href="/"
            className={cn(
              "flex items-center gap-2 rounded-md px-3 py-2 font-medium",
              staff ? "text-[var(--hm-ink-on-dark)] hover:bg-white/10" : "text-[var(--hm-ink-body)] hover:bg-[var(--hm-bg-subtle)]"
            )}
          >
            <Home className="h-3.5 w-3.5" aria-hidden="true" />
            Public website
          </Link>
        </div>
      </aside>

      <main className="min-w-0 space-y-6 p-4 sm:p-8">{children}</main>
    </div>
  );
}
