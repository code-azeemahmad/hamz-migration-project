import { Check } from "lucide-react";
import { CASE_STAGES, caseStatusInfo } from "@/lib/utilities/case-status";
import { cn } from "@/lib/utilities/cn";

/** Four-stage progress line for a case, read out as "Stage 3 of 4: Review (current)". */
export function CaseProgress({ status }: { status: string }) {
  const info = caseStatusInfo(status);
  const current = info.stage;
  return (
    <ol aria-label="Case progress" className="grid grid-cols-4 gap-1.5">
      {CASE_STAGES.map((stage, i) => {
        const done = i < current || (i === current && status === "COMPLETED");
        const isCurrent = i === current && status !== "COMPLETED";
        return (
          <li key={stage} aria-current={isCurrent ? "step" : undefined} className="min-w-0">
            <div
              className={cn(
                "h-1.5 rounded-full",
                done ? "bg-[var(--hm-primary)]" : isCurrent ? (info.needsAction ? "bg-[var(--hm-warning-fg)]" : "bg-[var(--hm-gold)]") : "bg-[var(--hm-border-subtle)]"
              )}
            />
            <p
              className={cn(
                "mt-1.5 flex items-center gap-1 text-xs sm:text-sm",
                isCurrent ? "font-semibold text-[var(--hm-ink-body)]" : done ? "text-[var(--hm-ink-body)]" : "text-[var(--hm-ink-muted)]"
              )}
            >
              {done && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--hm-primary)]" aria-hidden="true" />}
              <span className="truncate">{stage}</span>
              <span className="sr-only">
                {done ? " (done)" : isCurrent ? (info.needsAction ? " (current, action needed)" : " (current)") : ""}
              </span>
            </p>
          </li>
        );
      })}
    </ol>
  );
}
