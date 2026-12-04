import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utilities/cn";
import { BUSINESS_PLACEHOLDER } from "@/lib/mock-data/public-content";

interface MarnBadgeProps {
  compact?: boolean;
  className?: string;
}

/** Registration number of the lead agent (owner-confirmed, ODR-006). */
export function MarnBadge({ compact = false, className }: MarnBadgeProps) {
  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 rounded-[var(--hm-radius-md)] border border-[var(--hm-gold-soft)] bg-white px-3 py-1.5",
        className
      )}
    >
      <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--hm-gold-deep)]" aria-hidden="true" />
      <div className="leading-tight">
        <p className="text-xs font-semibold tracking-wide text-[var(--hm-primary)]">
          {BUSINESS_PLACEHOLDER.marnDisplay}
        </p>
        {!compact && <p className="text-xs text-[var(--hm-ink-muted)]">Registered migration agent</p>}
      </div>
    </div>
  );
}
