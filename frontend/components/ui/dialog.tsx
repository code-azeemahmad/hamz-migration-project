"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";

/**
 * Confirmation for consequential actions (error prevention, Nielsen #5).
 *
 * Uses the native <dialog> element with showModal(): the browser traps focus, makes the
 * page behind inert and closes on Escape (reported through onCancel). Focus starts on the
 * safe choice ("Go back") and returns to whatever opened the dialog when it closes.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = "Go back",
  tone = "primary",
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  children?: React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  const returnFocus = React.useRef<HTMLElement | null>(null);
  const titleId = React.useId();
  const bodyId = React.useId();

  React.useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnFocus.current = document.activeElement as HTMLElement | null;
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
      cancelRef.current?.focus();
    } else if (!open && dialog.open) {
      if (typeof dialog.close === "function") dialog.close();
      else dialog.removeAttribute("open");
      returnFocus.current?.focus?.();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={children ? bodyId : undefined}
      onCancel={(e) => {
        // Escape: let React state decide, so open and the DOM never disagree.
        e.preventDefault();
        if (!busy) onCancel();
      }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-[var(--hm-radius-lg)] border border-[var(--hm-border-subtle)] bg-white p-0 text-[var(--hm-ink-body)] shadow-[var(--hm-shadow-overlay)] backdrop:bg-[rgba(16,44,37,0.45)]"
    >
      {open && (
        <div className="flex flex-col gap-3 p-6">
          <h2 id={titleId} className="font-sans text-lg font-semibold text-[var(--hm-ink-body)]">
            {title}
          </h2>
          {children && (
            <div id={bodyId} className="text-sm leading-relaxed">
              {children}
            </div>
          )}
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            <Button ref={cancelRef} variant="secondary" onClick={onCancel} disabled={busy}>
              {cancelLabel}
            </Button>
            <Button variant={tone} onClick={onConfirm} loading={busy}>
              {confirmLabel}
            </Button>
          </div>
        </div>
      )}
    </dialog>
  );
}
