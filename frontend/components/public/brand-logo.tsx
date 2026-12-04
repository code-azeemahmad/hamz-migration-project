import Link from "next/link";
import { cn } from "@/lib/utilities/cn";

interface BrandLogoProps {
  variant?: "dark" | "light";
  className?: string;
}

export function BrandLogo({ variant = "dark", className }: BrandLogoProps) {
  const isLight = variant === "light";

  return (
    <Link
      href="/"
      className={cn("inline-flex items-center gap-2.5 group", className)}
      aria-label="HAMZ Migration, home"
    >
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M5 4H11V14L19 7V4H27V28H21V18L13 25V28H5V4Z"
          fill={isLight ? "var(--hm-gold)" : "var(--hm-primary)"}
        />
        <path
          d="M11 14L21 6V12L11 20V14Z"
          fill={isLight ? "var(--hm-bg-canvas)" : "var(--hm-gold)"}
        />
      </svg>
      <span
        className={cn(
          "text-sm font-semibold tracking-[0.12em] uppercase transition-colors",
          isLight
            ? "text-white group-hover:text-[var(--hm-gold-soft)]"
            : "text-[var(--hm-primary)] group-hover:text-[var(--hm-primary-hover)]"
        )}
      >
        HAMZ Migration
      </span>
    </Link>
  );
}
