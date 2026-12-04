import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utilities/cn";
import { BUSINESS_PLACEHOLDER } from "@/lib/mock-data/public-content";

interface MarnBadgeProps {
  compact?: boolean;
  className?: string;
}

export function MarnBadge({ compact = false, className }: MarnBadgeProps) {
  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 rounded-md border border-[var(--hm-gold-soft)] bg-white px-3 py-1.5 shadow-xs",
        className
      )}
      title={BUSINESS_PLACEHOLDER.verificationBadge}
    >
      <ShieldCheck
        className="h-4 w-4 shrink-0 text-[var(--hm-gold-deep)]"
        aria-hidden="true"
      />
      <div className="leading-tight">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[var(--hm-primary)]">
          <span>{BUSINESS_PLACEHOLDER.marnDisplay}</span>
          <span className="rounded bg-[var(--hm-gold-tint)] px-1 py-0.2 text-[9px] font-medium uppercase tracking-wider text-[var(--hm-gold-deep)]">
            Draft
          </span>
        </div>
        {!compact && (
          <p className="text-[10px] text-[var(--hm-ink-muted)]">
            Registered Migration Agent · Pending Verification
          </p>
        )}
      </div>
    </div>
  );
}
