import * as React from "react";
import { cn } from "@/lib/utilities/cn";

/*
 * Single-choice groups built on native radio inputs, styled as cards.
 * Native radios give the right semantics for free: one tab stop per group, arrow keys
 * move the choice, and the group name comes from the <legend>.
 */

export function ChoiceGroup({
  legend,
  hint,
  className,
  legendClassName,
  children,
}: {
  legend: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
  legendClassName?: string;
  children: React.ReactNode;
}) {
  const hintId = React.useId();
  return (
    <fieldset className={cn("min-w-0", className)} aria-describedby={hint ? hintId : undefined}>
      <legend className={cn("text-sm font-semibold text-[var(--hm-ink-body)]", legendClassName)}>
        {legend}
      </legend>
      {hint && (
        <p id={hintId} className="mt-1 text-sm text-[var(--hm-ink-muted)]">
          {hint}
        </p>
      )}
      {children}
    </fieldset>
  );
}

export function ChoiceCard({
  name,
  value,
  checked,
  onChange,
  title,
  description,
  aside,
  className,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: (value: string) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Small trailing detail, e.g. a duration. */
  aside?: React.ReactNode;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--hm-radius-md)] border bg-white px-3.5 py-3 text-left transition-colors",
        "border-[var(--hm-border-strong)] hover:bg-[var(--hm-bg-subtle)]",
        "has-[:checked]:border-2 has-[:checked]:border-[var(--hm-primary)] has-[:checked]:bg-[var(--hm-sage)]",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--hm-focus)]",
        className
      )}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={() => onChange(value)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--hm-primary)] focus-visible:outline-none"
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className="text-sm font-semibold text-[var(--hm-ink-body)]">{title}</span>
          {aside && <span className="shrink-0 text-sm text-[var(--hm-ink-muted)]">{aside}</span>}
        </span>
        {description && (
          <span className="mt-0.5 block text-sm text-[var(--hm-ink-muted)]">{description}</span>
        )}
      </span>
    </label>
  );
}
