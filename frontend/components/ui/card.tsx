import * as React from "react";
import { cn } from "@/lib/utilities/cn";

export function Card({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-[var(--hm-radius-lg)] border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-surface)] shadow-[var(--hm-shadow-card)] transition-shadow duration-200",
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-6 pb-3", className)} {...props} />;
}

export function CardTitle({
  className,
  as: Heading = "h3",
  ...props
}: React.HTMLAttributes<HTMLHeadingElement> & {
  /** Heading level; use h2 for cards directly under a page's h1. */
  as?: "h1" | "h2" | "h3" | "h4";
}) {
  return (
    <Heading
      className={cn(
        "font-editorial text-xl font-semibold tracking-tight text-[var(--hm-primary)]",
        className
      )}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn("text-sm leading-relaxed text-[var(--hm-ink-muted)]", className)}
      {...props}
    />
  );
}

export function CardContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-6 pb-6", className)} {...props} />;
}
