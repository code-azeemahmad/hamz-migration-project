"use client";

import { useAuth } from "@/components/auth/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState, StatCard } from "@/components/workspace/workspace-ui";
import { OPEN_REQUEST_STATUSES, upcomingAppointments, type PortalData } from "@/components/portal/portal-data";
import type { PortalTab } from "@/components/portal/applicant-portal";
import { formatDateTime, formatStatus } from "@/lib/utilities/format";

export function PortalOverview({
  data,
  onNavigate,
  onBook,
}: {
  data: PortalData;
  onNavigate: (tab: PortalTab) => void;
  /** Opens the in-portal booking form. */
  onBook: () => void;
}) {
  const { user } = useAuth();
  const cases = data.cases.data ?? [];
  const openRequests = (data.requests.data ?? []).filter((r) => OPEN_REQUEST_STATUSES.has(r.status));
  const next = upcomingAppointments(data.appointments.data)[0];
  const unread = (data.notifications.data ?? []).filter((n) => !n.read_at).length;
  const unreadMessages = data.unreadMessages.data?.unread_count ?? 0;
  const loading = data.cases.isLoading || data.requests.isLoading || data.appointments.isLoading;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-2xl font-semibold text-[var(--hm-primary)] sm:text-3xl">
          Welcome{user ? `, ${user.full_name}` : ""}
        </h1>
        <p className="mt-1 text-sm text-[var(--hm-ink-muted)]">
          Your cases, documents and consultations with HAMZ Migration in one place.
        </p>
      </div>

      {data.cases.error && <ErrorState error={data.cases.error} onRetry={data.cases.reload} />}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active cases" value={loading ? "…" : cases.length} />
        <StatCard
          label="Documents requested"
          value={loading ? "…" : openRequests.length}
          hint={openRequests.length > 0 ? "Action needed" : "Nothing outstanding"}
          tone={openRequests.length > 0 ? "attention" : "default"}
        />
        <StatCard
          label="Next consultation"
          value={next ? formatDateTime(next.effective_starts_at || next.starts_at, next.applicant_timezone) : "None booked"}
          hint={next?.consultation_type_name ?? undefined}
        />
        <StatCard label="Unread notifications" value={unread} />
      </div>

      {unreadMessages > 0 && (
        <Card className="border-[var(--hm-gold-soft)] bg-white">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <span>
              You have {unreadMessages} unread message{unreadMessages === 1 ? "" : "s"} from your HAMZ
              Migration team.
            </span>
            <Button size="sm" onClick={() => onNavigate("messages")}>
              Read messages
            </Button>
          </CardContent>
        </Card>
      )}

      {openRequests.length > 0 && (
        <Card className="border-[var(--hm-warning-border)] bg-white">
          <CardHeader>
            <CardTitle className="text-base">Documents we need from you</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {openRequests.slice(0, 3).map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-medium text-[var(--hm-primary)]">{r.title}</span>
                <span className="text-xs text-[var(--hm-ink-muted)]">
                  {r.status === "REJECTED" ? "Please upload again" : r.due_at ? `Due ${formatDateTime(r.due_at)}` : "Requested"}
                </span>
              </div>
            ))}
            <Button size="sm" onClick={() => onNavigate("documents")}>
              Upload documents
            </Button>
          </CardContent>
        </Card>
      )}

      <Card className="bg-white">
        <CardHeader>
          <CardTitle className="text-base">Case progress</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {data.cases.isLoading ? (
            <LoadingState />
          ) : cases.length === 0 ? (
            <EmptyState title="No cases yet">
              Once our team opens a case for you, its progress will appear here.{" "}
              <button type="button" className="font-medium underline" onClick={onBook}>
                Book a consultation
              </button>
            </EmptyState>
          ) : (
            cases.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-4"
              >
                <div>
                  <p className="text-xs font-semibold text-[var(--hm-gold-deep)]">{c.case_reference}</p>
                  <p className="text-sm font-semibold text-[var(--hm-primary)]">
                    Subclass {c.visa_subclass_code} · {c.title}
                  </p>
                </div>
                <Badge variant="gold">{formatStatus(c.client_visible_status)}</Badge>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {!next && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--hm-border-subtle)] bg-white p-5">
          <p className="text-sm text-[var(--hm-ink-body)]">Need to speak with your migration practitioner?</p>
          <Button size="sm" onClick={onBook}>
            Book a consultation
          </Button>
        </div>
      )}
    </div>
  );
}
