"use client";

import * as React from "react";
import { cn } from "@/lib/utilities/cn";

/*
 * Form primitives. Every control has a visible label; hints and errors are tied to the
 * control with aria-describedby, and an error sets aria-invalid. Controls are at least
 * 44px tall, with a 3:1 border (WCAG 1.4.11) and the global focus ring.
 */

export const controlClass =
  "w-full min-h-11 rounded-[var(--hm-radius-md)] border border-[var(--hm-border-strong)] bg-white px-3 py-2 text-sm text-[var(--hm-ink-body)] placeholder:text-[var(--hm-ink-muted)] focus:border-[var(--hm-primary)] disabled:cursor-not-allowed disabled:bg-[var(--hm-bg-subtle)] aria-[invalid=true]:border-2 aria-[invalid=true]:border-[var(--hm-danger-fg)]";

export const labelTextClass = "block text-sm font-semibold text-[var(--hm-ink-body)]";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return <input ref={ref} className={cn(controlClass, className)} {...props} />;
  }
);

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, ...props }, ref) {
    return <select ref={ref} className={cn(controlClass, "pr-8", className)} {...props} />;
  }
);

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, ...props }, ref) {
  return <textarea ref={ref} className={cn(controlClass, "min-h-24", className)} {...props} />;
});

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn(labelTextClass, className)} {...props} />;
}

/** Props a Field hands to its control so label, hint and error stay connected. */
export interface FieldControlProps {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  required?: boolean;
}

/**
 * Label + optional hint + control + optional error, wired together:
 *
 *   <Field label="Email address" hint="We send your confirmation here." error={err} required>
 *     {(p) => <Input type="email" {...p} value={email} onChange={…} />}
 *   </Field>
 */
export function Field({
  label,
  hint,
  error,
  required,
  optional,
  id: idProp,
  className,
  children,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  required?: boolean;
  /** Shows "(optional)" after the label. */
  optional?: boolean;
  id?: string;
  className?: string;
  children: (control: FieldControlProps) => React.ReactNode;
}) {
  const generated = React.useId();
  const id = idProp ?? generated;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className={labelTextClass}>
        {label}
        {optional && <span className="font-normal text-[var(--hm-ink-muted)]"> (optional)</span>}
      </label>
      {hint && (
        <p id={hintId} className="text-sm text-[var(--hm-ink-muted)]">
          {hint}
        </p>
      )}
      {children({
        id,
        "aria-describedby": describedBy,
        "aria-invalid": error ? true : undefined,
        required,
      })}
      {error && (
        <p id={errorId} className="text-sm font-semibold text-[var(--hm-danger-fg)]">
          {error}
        </p>
      )}
    </div>
  );
}
