"use client";

import { useId, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  SectionHeader,
  fieldClass,
  labelClass,
} from "@/components/workspace/workspace-ui";
import { AdminCaseDetail } from "@/components/admin/admin-case-detail";
import { bffClient, type BffStaffMember } from "@/lib/bff-client";
import { useBffQuery } from "@/lib/hooks/use-bff-query";
import { formatDate, formatStatus } from "@/lib/utilities/format";
import { CASE_INTERNAL_STATUSES } from "@/lib/utilities/staff-options";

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
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  const cases = useBffQuery(
    () => bffClient.getAdminCases({ internal_status: status || undefined, search: search || undefined, limit: 100 }),
    [status, search],
    isAuthenticated && !focusCaseId
  );

  if (focusCaseId) {
    return (
      <div className="space-y-4">
        <Button size="sm" variant="ghost" onClick={() => onFocusCase(null)}>
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          All cases
        </Button>
        <AdminCaseDetail caseId={focusCaseId} staff={staff} consultants={consultants} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Cases"
        description="Consultants see the cases assigned to them; administrators see every case."
      />
      <form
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
      </form>

      {cases.isLoading ? (
        <LoadingState />
      ) : cases.error ? (
        <ErrorState error={cases.error} onRetry={cases.reload} />
      ) : (cases.data ?? []).length === 0 ? (
        <EmptyState title="No cases match these filters" />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--hm-border-subtle)] bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] text-xs text-[var(--hm-ink-muted)]">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Case</th>
                <th scope="col" className="px-4 py-3 font-semibold">Applicant</th>
                <th scope="col" className="px-4 py-3 font-semibold">Consultant</th>
                <th scope="col" className="px-4 py-3 font-semibold">Internal status</th>
                <th scope="col" className="px-4 py-3 font-semibold">Client sees</th>
                <th scope="col" className="px-4 py-3 font-semibold">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--hm-border-subtle)]">
              {(cases.data ?? []).map((c) => (
                <tr key={c.id} className="hover:bg-[var(--hm-bg-subtle)]/60">
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      className="text-left font-semibold text-[var(--hm-primary)] underline-offset-2 hover:underline"
                      onClick={() => onFocusCase(c.id)}
                    >
                      {c.case_reference}
                    </button>
                    <p className="text-xs text-[var(--hm-ink-muted)]">
                      {c.visa_subclass_code} · {c.title}
                    </p>
                  </td>
                  <td className="px-4 py-3">{c.applicant_name || c.applicant_email || "—"}</td>
                  <td className="px-4 py-3">{c.consultant_name || "Unassigned"}</td>
                  <td className="px-4 py-3">
                    <Badge>{formatStatus(c.internal_status)}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant="gold">{formatStatus(c.client_visible_status)}</Badge>
                  </td>
                  <td className="px-4 py-3 text-xs text-[var(--hm-ink-muted)]">{formatDate(c.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
