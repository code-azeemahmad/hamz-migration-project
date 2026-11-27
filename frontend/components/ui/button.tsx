import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utilities/cn";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hm-gold)] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        primary:
          "bg-[var(--hm-navy)] text-white border border-[var(--hm-gold-soft)]/70 shadow-sm hover:bg-[var(--hm-navy-hover)]",
        secondary:
          "bg-white text-[var(--hm-navy)] border border-[var(--hm-border-strong)] hover:bg-[var(--hm-bg-subtle)]",
        gold: "bg-[var(--hm-gold)] text-[var(--hm-navy)] font-semibold hover:bg-[var(--hm-gold-soft)]",
        ghost:
          "text-[var(--hm-navy)] hover:bg-[var(--hm-bg-muted)]/60",
        link: "text-[var(--hm-navy)] underline underline-offset-4 decoration-[var(--hm-gold)] hover:decoration-[var(--hm-navy)] p-0 h-auto",
      },
      size: {
        sm: "h-9 px-3.5 text-xs",
        md: "h-11 px-5 text-sm",
        lg: "h-12 px-6 text-base",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export function Button({
  className,
  variant,
  size,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
