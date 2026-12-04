"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Inbox, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { controlClass, labelTextClass } from "@/components/ui/field";
import { cn } from "@/lib/utilities/cn";
import type { BffError } from "@/lib/bff-client";

export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 py-10 text-sm text-[var(--hm-ink-muted)]"
    >
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
}: {
  error: BffError | string;
  onRetry?: () => void;
}) {
  const message = typeof error === "string" ? error : error.detail;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--hm-radius-md)] border border-[var(--hm-danger-border)] bg-[var(--hm-danger-bg)] p-4 text-sm text-[var(--hm-danger-fg)]"
    >
      <span className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        {message || "Something went wrong."}
      </span>
      {onRetry && (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-[var(--hm-radius-lg)] border border-dashed border-[var(--hm-border-strong)] p-8 text-center">
      <Inbox className="mx-auto h-6 w-6 text-[var(--hm-slate)]" aria-hidden="true" />
      <p className="mt-2 text-sm font-semibold text-[var(--hm-primary)]">{title}</p>
      {children && <div className="mt-1 text-sm text-[var(--hm-ink-muted)]">{children}</div>}
    </div>
  );
}

export type NoticeTone = "success" | "error";

export interface Notice {
  tone: NoticeTone;
  message: string;
}

/**
 * Outcome of the last action. Both live regions stay mounted (screen readers often miss
 * regions inserted together with their text); when a notice appears it is scrolled into
 * view, because the action that caused it may be far down the page.
 */
export function NoticeBanner({ notice, onDismiss }: { notice: Notice | null; onDismiss?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (notice) ref.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [notice]);
  const success = notice?.tone === "success";
  const body = notice && (
    <div
      className={cn(
        "flex items-start justify-between gap-3 rounded-[var(--hm-radius-md)] border px-4 py-3 text-sm font-medium",
        success
          ? "border-[var(--hm-success-border)] bg-[var(--hm-success-bg)] text-[var(--hm-success-fg)]"
          : "border-[var(--hm-danger-border)] bg-[var(--hm-danger-bg)] text-[var(--hm-danger-fg)]"
      )}
    >
      <span className="flex items-center gap-2">
        {success ? (
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
        ) : (
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        )}
        {notice.message}
      </span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="min-h-6 shrink-0 text-sm font-semibold underline underline-offset-2"
        >
          Dismiss
        </button>
      )}
    </div>
  );
  return (
    <div ref={ref} className={notice ? "scroll-mt-24" : undefined}>
      <div role="status">{success ? body : null}</div>
      <div role="alert">{notice && !success ? body : null}</div>
    </div>
  );
}

export function SectionHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        {/* Each workspace section is a page of its own: its title is the page's h1. */}
        <h1 className="font-editorial text-2xl font-semibold text-[var(--hm-primary)] sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 text-base text-[var(--hm-ink-secondary)]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: "default" | "attention";
}) {
  return (
    <div
      className={cn(
        "rounded-[var(--hm-radius-lg)] border bg-white p-5",
        tone === "attention" ? "border-2 border-[var(--hm-warning-fg)]" : "border-[var(--hm-border-subtle)]"
      )}
    >
      <p className="text-xs font-medium text-[var(--hm-ink-muted)]">{label}</p>
      <p className="mt-2 font-editorial text-2xl font-semibold text-[var(--hm-primary)]">{value}</p>
      {hint && <p className="mt-1 text-xs text-[var(--hm-ink-muted)]">{hint}</p>}
    </div>
  );
}

/** Shared form control classes (same look as components/ui/field.tsx). */
export const fieldClass = cn(controlClass, "mt-1");
export const labelClass = labelTextClass;
