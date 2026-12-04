import * as React from "react";
import { cn } from "@/lib/utilities/cn";

interface SectionHeadingProps {
  eyebrow?: string;
  title: string;
  description?: string;
  rightSlot?: React.ReactNode;
  className?: string;
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  rightSlot,
  className,
}: SectionHeadingProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className="max-w-2xl">
        {eyebrow && (
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--hm-gold-deep)]">
            {eyebrow}
          </p>
        )}
        <h2 className="font-editorial text-2xl font-semibold tracking-tight text-[var(--hm-primary)] sm:text-3xl">
          {title}
        </h2>
        {description && (
          <p className="mt-2.5 text-sm leading-relaxed text-[var(--hm-ink-body)] sm:text-base">
            {description}
          </p>
        )}
      </div>
      {rightSlot && <div className="shrink-0">{rightSlot}</div>}
    </div>
  );
}
