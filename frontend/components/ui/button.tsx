import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utilities/cn";

/*
 * Buttons share one focus style (the global 2px ring in styles/globals.css) and a
 * minimum height of 40px (44px for md/lg), above WCAG 2.2's 24px target minimum.
 */
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--hm-radius-md)] text-sm font-semibold transition-colors disabled:pointer-events-none disabled:opacity-60 aria-busy:cursor-progress",
  {
    variants: {
      variant: {
        primary:
          "bg-[var(--hm-primary)] text-white shadow-sm hover:bg-[var(--hm-primary-hover)]",
        secondary:
          "bg-white text-[var(--hm-primary)] border border-[var(--hm-primary)] hover:bg-[var(--hm-sage)]",
        gold: "bg-[var(--hm-gold-soft)] text-[var(--hm-primary-hover)] hover:bg-[var(--hm-gold)]",
        danger:
          "bg-[var(--hm-danger-fg)] text-white shadow-sm hover:bg-[var(--hm-danger-hover)]",
        ghost: "text-[var(--hm-primary)] hover:bg-[var(--hm-sage)]",
        link: "text-[var(--hm-primary)] underline underline-offset-4 decoration-[var(--hm-gold)] hover:decoration-[var(--hm-primary)] p-0 h-auto",
      },
      size: {
        sm: "min-h-10 px-3.5 text-sm",
        md: "min-h-11 px-5 text-sm",
        lg: "min-h-12 px-6 text-base",
      },
    },
    compoundVariants: [{ variant: "link", className: "min-h-0 px-0" }],
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /** Shows the button as working: sets aria-busy and blocks repeat clicks. */
  loading?: boolean;
  ref?: React.Ref<HTMLButtonElement>;
}

export function Button({
  className,
  variant,
  size,
  type = "button",
  loading = false,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
