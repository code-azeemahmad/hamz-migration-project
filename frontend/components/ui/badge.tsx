import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utilities/cn";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
  {
    variants: {
      variant: {
        neutral:
          "border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] text-[var(--hm-ink-body)]",
        navy: "border-[var(--hm-navy)] bg-[var(--hm-navy)] text-white",
        gold: "border-[var(--hm-gold-soft)] bg-[var(--hm-gold-tint)] text-[var(--hm-navy)]",
        placeholder:
          "border-amber-300/80 bg-amber-50 text-amber-900",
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
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
