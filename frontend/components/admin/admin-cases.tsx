"use client";

import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { DataTable, type DataColumn } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  SectionHeader,
  fieldClass,
  labelClass,
} from "@/components/workspace/workspace-ui";
import { AdminCaseDetail } from "@/components/admin/admin-case-detail";
import { bffClient, type BffCaseInternalDetail, type BffStaffMember } from "@/lib/bff-client";
import { usePagedQuery } from "@/lib/hooks/use-paged-query";
import { formatDate, formatStatus } from "@/lib/utilities/format";
import { CASE_CLIENT_STATUSES, CASE_INTERNAL_STATUSES } from "@/lib/utilities/staff-options";

export function caseHref(caseId: string) {
  return `/admin?section=cases&case=${encodeURIComponent(caseId)}`;
}

export function AdminCases({
  staff,
  consultants,
  focusCaseId,
  onFocusCase,
}: {
  staff: BffStaffMember[];
  consultants: BffStaffMember[];
  focusCaseId: string | null;
  onFocusCase: (caseId: string | null) => void;
}) {
  const { isAuthenticated } = useAuth();
  const ids = useId();
  const [status, setStatus] = useState("");
  const [clientStatus, setClientStatus] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const previousCase = useRef(focusCaseId);

  const cases = usePagedQuery(
    ({ limit, offset }) =>
      bffClient.getAdminCases({
        internal_status: status || undefined,
        client_visible_status: clientStatus || undefined,
        search: search || undefined,
        limit,
        offset,
      }),
    [status, clientStatus, search],
    isAuthenticated && !focusCaseId
  );

  // Back from a case to the list: focus the list heading (the detail moves focus itself).
  useEffect(() => {
    const was = previousCase.current;
    previousCase.current = focusCaseId;
    if (was && !focusCaseId) {
      const heading = listRef.current?.querySelector("h1");
      heading?.setAttribute("tabindex", "-1");
      heading?.focus();
    }
  }, [focusCaseId]);

  if (focusCaseId) {
    return (
      <div className="space-y-4">
        <a
          href="/admin?section=cases"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onFocusCase(null);
          }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-[var(--hm-radius-md)] px-2 text-sm font-semibold text-[var(--hm-primary)] hover:bg-[var(--hm-bg-subtle)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All cases
        </a>
        <AdminCaseDetail caseId={focusCaseId} staff={staff} consultants={consultants} />
      </div>
    );
  }

  const open = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onFocusCase(id);
  };

  const columns: DataColumn<BffCaseInternalDetail>[] = [
    {
      key: "case",
      header: "Case",
      rowHeader: true,
      sortValue: (c) => c.case_reference,
      cell: (c) => (
        <>
          <a
            href={caseHref(c.id)}
            onClick={(e) => open(e, c.id)}
            className="font-semibold text-[var(--hm-primary)] underline underline-offset-2 hover:no-underline"
          >
            {c.case_reference}
          </a>
          <span className="block text-xs text-[var(--hm-ink-muted)]">
            {c.visa_subclass_code} · {c.title}
          </span>
        </>
      ),
    },
    {
      key: "applicant",
      header: "Applicant",
      sortValue: (c) => c.applicant_name || c.applicant_email || "",
      cell: (c) => c.applicant_name || c.applicant_email || "—",
    },
    {
      key: "consultant",
      header: "Consultant",
      sortValue: (c) => c.consultant_name || "",
      cell: (c) => c.consultant_name || <span className="text-[var(--hm-ink-muted)]">Unassigned</span>,
    },
    {
      key: "internal",
      header: "Internal status",
      sortValue: (c) => formatStatus(c.internal_status),
      cell: (c) => <StatusBadge status={c.internal_status} />,
    },
    {
      key: "client",
      header: "Client sees",
      sortValue: (c) => formatStatus(c.client_visible_status),
      cell: (c) => <StatusBadge status={c.client_visible_status} />,
    },
    {
      key: "updated",
      header: "Updated",
      sortValue: (c) => c.updated_at,
      cell: (c) => <span className="whitespace-nowrap text-[var(--hm-ink-muted)]">{formatDate(c.updated_at)}</span>,
    },
  ];

  const filtered = Boolean(status || clientStatus || search);

  return (
    <div ref={listRef} className="space-y-6">
      <SectionHeader
        title="Cases"
        description="Consultants see the cases assigned to them; administrators see every case."
      />
      <form
        role="search"
        aria-label="Filter cases"
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(searchInput.trim());
        }}
      >
        <div>
          <label htmlFor={`${ids}-status`} className={labelClass}>
            Internal status
          </label>
          <select id={`${ids}-status`} className={fieldClass} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {CASE_INTERNAL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {formatStatus(s)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${ids}-client`} className={labelClass}>
            Client sees
          </label>
          <select
            id={`${ids}-client`}
            className={fieldClass}
            value={clientStatus}
            onChange={(e) => setClientStatus(e.target.value)}
          >
            <option value="">All</option>
            {CASE_CLIENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {formatStatus(s)}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-56 flex-1">
          <label htmlFor={`${ids}-search`} className={labelClass}>
            Search reference, title or applicant
          </label>
          <input
            id={`${ids}-search`}
            type="search"
            className={fieldClass}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <Button type="submit" size="sm" variant="secondary">
          Search
        </Button>
        {filtered && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setStatus("");
              setClientStatus("");
              setSearch("");
              setSearchInput("");
            }}
          >
            Clear filters
          </Button>
        )}
      </form>

      {cases.isLoading ? (
        <LoadingState />
      ) : cases.error ? (
        <ErrorState error={cases.error} onRetry={cases.reload} />
      ) : cases.rows.length === 0 ? (
        <EmptyState title={cases.page > 0 ? "No more cases" : "No cases match these filters"} />
      ) : (
        <div className="space-y-3">
          <DataTable caption="Cases" columns={columns} rows={cases.rows} rowKey={(c) => c.id} />
          <p className="text-xs text-[var(--hm-ink-muted)]">Newest first. Sorting a column reorders this page only.</p>
        </div>
      )}
      <Pagination
        label="Cases"
        page={cases.page}
        pageSize={cases.pageSize}
        shown={cases.rows.length}
        hasNext={cases.hasNext}
        onPageChange={cases.setPage}
      />
    </div>
  );
}
