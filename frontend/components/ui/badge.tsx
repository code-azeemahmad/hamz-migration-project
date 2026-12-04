import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utilities/cn";

/* Status colour always comes with words; every pair passes 4.5:1. */
export const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
  {
    variants: {
      variant: {
        neutral:
          "border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] text-[var(--hm-ink-body)]",
        primary: "border-[var(--hm-primary)] bg-[var(--hm-primary)] text-white",
        gold: "border-[var(--hm-gold-soft)] bg-[var(--hm-gold-tint)] text-[var(--hm-primary-hover)]",
        success:
          "border-[var(--hm-success-border)] bg-[var(--hm-success-bg)] text-[var(--hm-success-fg)]",
        warning:
          "border-[var(--hm-warning-border)] bg-[var(--hm-warning-bg)] text-[var(--hm-warning-fg)]",
        danger:
          "border-[var(--hm-danger-border)] bg-[var(--hm-danger-bg)] text-[var(--hm-danger-fg)]",
        info: "border-[var(--hm-info-border)] bg-[var(--hm-info-bg)] text-[var(--hm-info-fg)]",
        /** Staff-only marker: dark, square, unmistakable next to client-visible content. */
        internal:
          "rounded-[var(--hm-radius-sm)] border-[var(--hm-primary-hover)] bg-[var(--hm-primary-hover)] text-white",
        /** Draft or unverified content awaiting owner review. */
        placeholder:
          "border-[var(--hm-warning-border)] bg-[var(--hm-warning-bg)] text-[var(--hm-warning-fg)]",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
