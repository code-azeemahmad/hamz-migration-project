"use client";

import { useId, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  NoticeBanner,
  SectionHeader,
  fieldClass,
  labelClass,
  type Notice,
} from "@/components/workspace/workspace-ui";
import { bffClient, type BffAppointment, type BffStaffMember } from "@/lib/bff-client";
import { StatusBadge } from "@/components/ui/status-badge";
import { useBffQuery } from "@/lib/hooks/use-bff-query";
import { useMountTime } from "@/lib/hooks/use-now";
import { formatDateTime, formatStatus } from "@/lib/utilities/format";
import { APPOINTMENT_STATUSES } from "@/lib/utilities/staff-options";
import { MyAvailability } from "@/components/admin/my-availability";

type Outcome = "COMPLETED" | "NO_SHOW" | "CANCELLED";

const OUTCOME_LABELS: Record<Outcome, string> = {
  COMPLETED: "Mark completed",
  NO_SHOW: "Mark no-show",
  CANCELLED: "Cancel",
};

type Range = "upcoming" | "week" | "month" | "past" | "all";

const RANGE_LABELS: Record<Range, string> = {
  upcoming: "Today onwards",
  week: "Next 7 days",
  month: "Next 30 days",
  past: "Before today",
  all: "All dates",
};

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** from_date / to_date for a range, from the start of today in the user's own time zone. */
function rangeDates(range: Range): { fromDate?: string; toDate?: string } {
  const today = startOfToday();
  const days = (n: number) => new Date(today.getTime() + n * 24 * 60 * 60 * 1000).toISOString();
  switch (range) {
    case "upcoming":
      return { fromDate: today.toISOString() };
    case "week":
      return { fromDate: today.toISOString(), toDate: days(7) };
    case "month":
      return { fromDate: today.toISOString(), toDate: days(30) };
    case "past":
      return { toDate: today.toISOString() };
    default:
      return {};
  }
}

export function AdminAppointments({ consultants = [] }: { consultants?: BffStaffMember[] }) {
  const { isAuthenticated, hasPermission, roles } = useAuth();
  const ids = useId();
  const [status, setStatus] = useState("");
  const [range, setRange] = useState<Range>("upcoming");
  const [consultant, setConsultant] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const canManage = hasPermission("appointment:manage");

  const appointments = useBffQuery(
    () =>
      bffClient.getAdminAppointments({
        status: status || undefined,
        consultantUserId: consultant || undefined,
        ...rangeDates(range),
      }),
    [status, range, consultant],
    isAuthenticated
  );
  const sync = useBffQuery(() => bffClient.getAdminCalendarSyncStatus(), [], isAuthenticated && canManage);

  // Upcoming ranges read soonest first; past ones most recent first.
  const list = [...(appointments.data ?? [])].sort((a, b) => {
    const diff = new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime();
    return range === "past" ? -diff : diff;
  });

  const triggerSync = async () => {
    const res = await bffClient.triggerAdminCalendarSync();
    if (res.error || !res.data) {
      setNotice({ tone: "error", message: res.error?.detail || "Calendar sync failed." });
      return;
    }
    setNotice({
      tone: "success",
      message: `Calendar sync finished: ${res.data.synced_connections} calendars checked, ${res.data.recreated_events} events recreated.`,
    });
    await Promise.all([sync.reload(), appointments.reload()]);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Appointments"
        description="Consultants see their own appointments; administrators and operations staff see all."
      />
      <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

      {roles.includes("consultant") && canManage && <MyAvailability />}

      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={`${ids}-range`} className={labelClass}>
            Show
          </label>
          <select
            id={`${ids}-range`}
            className={fieldClass}
            value={range}
            onChange={(e) => setRange(e.target.value as Range)}
          >
            {(Object.keys(RANGE_LABELS) as Range[]).map((r) => (
              <option key={r} value={r}>
                {RANGE_LABELS[r]}
              </option>
            ))}
          </select>
        </div>
        {consultants.length > 1 && (
          <div>
            <label htmlFor={`${ids}-consultant`} className={labelClass}>
              Consultant
            </label>
            <select
              id={`${ids}-consultant`}
              className={fieldClass}
              value={consultant}
              onChange={(e) => setConsultant(e.target.value)}
            >
              <option value="">All consultants</option>
              {consultants.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label htmlFor={`${ids}-status`} className={labelClass}>
            Status
          </label>
          <select id={`${ids}-status`} className={fieldClass} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {APPOINTMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {formatStatus(s)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {appointments.isLoading ? (
        <LoadingState />
      ) : appointments.error ? (
        <ErrorState error={appointments.error} onRetry={appointments.reload} />
      ) : list.length === 0 ? (
        <EmptyState title="No appointments match these filters" />
      ) : (
        <div className="space-y-3">
          {list.map((a) => (
            <AppointmentRow
              key={a.id}
              appt={a}
              canManage={canManage}
              onDone={async (message) => {
                setNotice({ tone: "success", message });
                await appointments.reload();
              }}
              onError={(message) => setNotice({ tone: "error", message })}
            />
          ))}
        </div>
      )}

      {canManage && (
        <Card className="bg-white">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle as="h2" className="text-base">Google Calendar sync</CardTitle>
            <Button size="sm" variant="secondary" onClick={() => void triggerSync()}>
              Run sync now
            </Button>
          </CardHeader>
          <CardContent>
            {sync.isLoading ? (
              <LoadingState />
            ) : sync.error ? (
              <ErrorState error={sync.error} onRetry={sync.reload} />
            ) : (sync.data ?? []).length === 0 ? (
              <p className="text-sm text-[var(--hm-ink-muted)]">
                No calendars connected. Local development uses the mock calendar adapter.
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
                {(sync.data ?? []).map((conn) => (
                  <li key={conn.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--hm-border-subtle)] p-3">
                    <span>
                      {formatStatus(conn.provider)} · last synced {formatDateTime(conn.last_synced_at)}
                      {conn.consecutive_failures > 0 && (
                        <span className="text-[var(--hm-danger-fg)]"> · {conn.consecutive_failures} failures</span>
                      )}
                    </span>
                    <Badge variant={conn.sync_status === "ACTIVE" ? "success" : "warning"}>
                      {formatStatus(conn.sync_status)}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function AppointmentRow({
  appt,
  canManage,
  onDone,
  onError,
}: {
  appt: BffAppointment;
  canManage: boolean;
  onDone: (message: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const id = useId();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const now = useMountTime();
  const active = appt.status === "CONFIRMED" || appt.status === "PENDING";
  const started = new Date(appt.starts_at).getTime() <= now;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outcome || !reason.trim()) return;
    setSaving(true);
    const res = await bffClient.adminOverrideAppointment(appt.id, { status: outcome, reason: reason.trim() });
    setSaving(false);
    if (res.error) {
      onError(res.error.detail);
      return;
    }
    setOutcome(null);
    setReason("");
    await onDone(`Appointment for ${appt.applicant_name || "the client"} updated: ${formatStatus(outcome).toLowerCase()}.`);
  };

  return (
    <Card className="bg-white">
      <CardContent className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-[var(--hm-primary)]">{appt.applicant_name || "Applicant"}</p>
            <p className="text-sm text-[var(--hm-ink-body)]">{formatDateTime(appt.starts_at, appt.consultant_timezone)}</p>
            <p className="text-xs text-[var(--hm-ink-muted)]">
              {appt.consultation_type_name || appt.consultation_type_code} · {formatStatus(appt.meeting_mode)} ·{" "}
              {appt.consultant_name || "Unassigned"}
              {appt.applicant_timezone !== appt.consultant_timezone
                ? ` · client time ${formatDateTime(appt.starts_at, appt.applicant_timezone)}`
                : ""}
            </p>
          </div>
          <StatusBadge status={appt.status} />
        </div>

        {canManage && active && !outcome && (
          <div className="mt-3 flex flex-wrap gap-2">
            {started && (
              <>
                <Button size="sm" variant="secondary" onClick={() => setOutcome("COMPLETED")}>
                  {OUTCOME_LABELS.COMPLETED}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setOutcome("NO_SHOW")}>
                  {OUTCOME_LABELS.NO_SHOW}
                </Button>
              </>
            )}
            <Button size="sm" variant="secondary" className="text-[var(--hm-danger-fg)]" onClick={() => setOutcome("CANCELLED")}>
              {OUTCOME_LABELS.CANCELLED}
            </Button>
          </div>
        )}

        {outcome && (
          <form onSubmit={submit} className="mt-3 space-y-2 border-t border-[var(--hm-border-subtle)] pt-3">
            <label htmlFor={id} className={labelClass}>
              Reason ({OUTCOME_LABELS[outcome].toLowerCase()}) — recorded in the audit log
            </label>
            <input id={id} className={fieldClass} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={saving || !reason.trim()}>
                Confirm
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => setOutcome(null)}>
                Back
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
