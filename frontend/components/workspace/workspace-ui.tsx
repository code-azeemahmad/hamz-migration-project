"use client";

import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Inbox, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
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
    <div className="rounded-lg border border-dashed border-[var(--hm-border-subtle)] p-8 text-center">
      <Inbox className="mx-auto h-6 w-6 text-[var(--hm-ink-muted)]" aria-hidden="true" />
      <p className="mt-2 text-sm font-medium text-[var(--hm-navy)]">{title}</p>
      {children && <div className="mt-1 text-xs text-[var(--hm-ink-muted)]">{children}</div>}
    </div>
  );
}

export type NoticeTone = "success" | "error";

export interface Notice {
  tone: NoticeTone;
  message: string;
}

export function NoticeBanner({ notice, onDismiss }: { notice: Notice | null; onDismiss?: () => void }) {
  if (!notice) return null;
  const success = notice.tone === "success";
  return (
    <div
      role={success ? "status" : "alert"}
      className={cn(
        "flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm",
        success
          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
          : "border-red-200 bg-red-50 text-red-800"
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
          className="text-xs font-medium underline underline-offset-2"
        >
          Dismiss
        </button>
      )}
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
        <h2 className="font-editorial text-xl font-semibold text-[var(--hm-navy)]">{title}</h2>
        {description && <p className="mt-1 text-sm text-[var(--hm-ink-muted)]">{description}</p>}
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
        "rounded-xl border bg-white p-5",
        tone === "attention" ? "border-amber-300" : "border-[var(--hm-border-subtle)]"
      )}
    >
      <p className="text-xs font-medium text-[var(--hm-ink-muted)]">{label}</p>
      <p className="mt-2 font-editorial text-2xl font-semibold text-[var(--hm-navy)]">{value}</p>
      {hint && <p className="mt-1 text-xs text-[var(--hm-ink-muted)]">{hint}</p>}
    </div>
  );
}

/** Shared form control classes. */
export const fieldClass =
  "mt-1 w-full rounded-md border border-[var(--hm-border-strong)] bg-white px-3 py-2 text-sm text-[var(--hm-ink-body)] focus:border-[var(--hm-navy)] focus:outline-none focus:ring-2 focus:ring-[var(--hm-gold)]/40";
export const labelClass = "block text-xs font-medium text-[var(--hm-ink-muted)]";
