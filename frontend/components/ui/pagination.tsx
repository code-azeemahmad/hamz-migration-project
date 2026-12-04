import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Previous / next paging for lists without a total count. Says which rows are shown
 * ("Showing 26–50") and disables the buttons at either end. Hidden when there is only one page.
 */
export function Pagination({
  label,
  page,
  pageSize,
  shown,
  hasNext,
  onPageChange,
}: {
  /** What is being paged, e.g. "Cases"; names the navigation landmark. */
  label: string;
  page: number;
  pageSize: number;
  /** Rows on the current page. */
  shown: number;
  hasNext: boolean;
  onPageChange: (page: number) => void;
}) {
  if (page === 0 && !hasNext) return null;
  const first = page * pageSize + 1;
  const last = page * pageSize + shown;
  return (
    <nav aria-label={`${label} pages`} className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <p className="text-[var(--hm-ink-muted)]">
        {shown === 0 ? "No more results" : `Showing ${first}–${last}`}
      </p>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" disabled={page === 0} onClick={() => onPageChange(page - 1)}>
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Previous<span className="sr-only"> page</span>
        </Button>
        <Button size="sm" variant="secondary" disabled={!hasNext} onClick={() => onPageChange(page + 1)}>
          Next<span className="sr-only"> page</span>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
