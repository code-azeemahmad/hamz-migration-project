"use client";

import { useAuth } from "@/components/auth/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, LoadingState, StatCard } from "@/components/workspace/workspace-ui";
import type { AdminSection } from "@/components/admin/staff-workspace";
import { bffClient } from "@/lib/bff-client";
import { useBffQuery } from "@/lib/hooks/use-bff-query";
import { formatDateTime, formatStatus } from "@/lib/utilities/format";

const OPEN_CASE_EXCLUDED = new Set(["COMPLETED_CLOSED"]);

export function AdminOverview({ onNavigate }: { onNavigate: (s: AdminSection) => void }) {
  const { user, isAuthenticated, hasPermission } = useAuth();
  const now = new Date();
  const weekAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const enquiries = useBffQuery(
    () => bffClient.getAdminEnquiries({ status: "NEW", limit: 100 }),
    [],
    isAuthenticated && hasPermission("enquiry:read")
  );
  const cases = useBffQuery(() => bffClient.getAdminCases({ limit: 100 }), [], isAuthenticated && hasPermission("case:read"));
  const requests = useBffQuery(
    () => bffClient.getAdminDocumentRequests(),
    [],
    isAuthenticated && hasPermission("document:read")
  );
  const appointments = useBffQuery(
    () => bffClient.getAdminAppointments({ fromDate: now.toISOString(), toDate: weekAhead.toISOString() }),
    [],
    isAuthenticated && hasPermission("appointment:read")
  );

  const openCases = (cases.data ?? []).filter((c) => !OPEN_CASE_EXCLUDED.has(c.internal_status));
  const awaitingReview = (requests.data ?? []).filter((r) => r.status === "RECEIVED");
  const upcoming = (appointments.data ?? [])
    .filter((a) => a.status === "CONFIRMED" || a.status === "PENDING")
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());

  // Lists come back at most 100 at a time (no totals in the API yet), so a full page reads "100+".
  const value = (loading: boolean, n: number, fetched = n) => (loading ? "…" : fetched >= 100 ? `${n}+` : n);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-2xl font-semibold text-[var(--hm-primary)] sm:text-3xl">
          Good day{user ? `, ${user.full_name}` : ""}
        </h1>
        <p className="mt-1 text-sm text-[var(--hm-ink-muted)]">
          What needs attention across the cases you can access.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="New enquiries"
          value={value(enquiries.isLoading, (enquiries.data ?? []).length)}
          tone={(enquiries.data ?? []).length > 0 ? "attention" : "default"}
        />
        <StatCard label="Open cases" value={value(cases.isLoading, openCases.length, (cases.data ?? []).length)} />
        <StatCard
          label="Documents awaiting review"
          value={value(requests.isLoading, awaitingReview.length)}
          tone={awaitingReview.length > 0 ? "attention" : "default"}
        />
        <StatCard label="Consultations next 7 days" value={value(appointments.isLoading, upcoming.length)} />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="bg-white">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle as="h2" className="text-base">Upcoming consultations</CardTitle>
            {hasPermission("appointment:read") && (
              <Button size="sm" variant="secondary" onClick={() => onNavigate("appointments")}>
                View all
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-2">
            {appointments.isLoading ? (
              <LoadingState />
            ) : upcoming.length === 0 ? (
              <EmptyState title="Nothing booked in the next 7 days" />
            ) : (
              upcoming.slice(0, 6).map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--hm-border-subtle)] p-3 text-sm">
                  <div>
                    <p className="font-medium text-[var(--hm-primary)]">{a.applicant_name || "Applicant"}</p>
                    <p className="text-xs text-[var(--hm-ink-muted)]">
                      {formatDateTime(a.starts_at, a.consultant_timezone)} · {a.consultation_type_name}
                    </p>
                  </div>
                  <Badge>{formatStatus(a.meeting_mode)}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="bg-white">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle as="h2" className="text-base">Documents awaiting review</CardTitle>
            {hasPermission("document:read") && (
              <Button size="sm" variant="secondary" onClick={() => onNavigate("documents")}>
                Review
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-2">
            {requests.isLoading ? (
              <LoadingState />
            ) : awaitingReview.length === 0 ? (
              <EmptyState title="Review queue is clear" />
            ) : (
              awaitingReview.slice(0, 6).map((r) => (
                <div key={r.id} className="flex justify-between gap-2 rounded-md border border-[var(--hm-border-subtle)] p-3 text-sm">
                  <span className="font-medium text-[var(--hm-primary)]">{r.title}</span>
                  <span className="text-xs text-[var(--hm-ink-muted)]">{formatDateTime(r.updated_at)}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
