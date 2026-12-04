"use client";

import { useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  NoticeBanner,
  SectionHeader,
  StatCard,
  type Notice,
} from "@/components/workspace/workspace-ui";
import { bffClient } from "@/lib/bff-client";
import { useBffQuery } from "@/lib/hooks/use-bff-query";
import { formatDateTime, formatStatus } from "@/lib/utilities/format";

export function AdminOperations() {
  const { isAuthenticated, hasPermission, roles } = useAuth();
  const canAudit = hasPermission("audit:read");
  const canJobs = roles.includes("super_admin") || roles.includes("operations_staff");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [sweeping, setSweeping] = useState(false);
  const [confirmSweep, setConfirmSweep] = useState(false);

  const audit = useBffQuery(() => bffClient.getAdminAuditLogs(), [], isAuthenticated && canAudit);
  const jobs = useBffQuery(() => bffClient.getAdminJobStatus(), [], isAuthenticated && canJobs);

  const sweep = async () => {
    setSweeping(true);
    const res = await bffClient.triggerAdminJobSweep(20);
    setSweeping(false);
    setConfirmSweep(false);
    if (res.error || !res.data) {
      setNotice({ tone: "error", message: res.error?.detail || "The worker sweep failed." });
      return;
    }
    setNotice({
      tone: "success",
      message: `Processed ${res.data.jobs_processed} email jobs and ${res.data.reminders_processed} reminders.`,
    });
    await jobs.reload();
  };

  return (
    <div className="space-y-6">
      <SectionHeader title="Audit & operations" />
      <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

      {canJobs && (
        <Card className="bg-white">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle as="h2" className="text-base">Email & reminder queue</CardTitle>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => void jobs.reload()}>
                Refresh
              </Button>
              <Button size="sm" disabled={sweeping} onClick={() => setConfirmSweep(true)}>
                Process queue now…
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {jobs.isLoading ? (
              <LoadingState />
            ) : jobs.error ? (
              <ErrorState error={jobs.error} onRetry={jobs.reload} />
            ) : jobs.data ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard label="Emails queued" value={jobs.data.jobs_queued} />
                <StatCard label="Emails sent" value={jobs.data.jobs_sent} />
                <StatCard
                  label="Failed / dead-letter"
                  value={`${jobs.data.jobs_failed} / ${jobs.data.jobs_dead_letter}`}
                  tone={jobs.data.jobs_dead_letter > 0 ? "attention" : "default"}
                />
                <StatCard label="Reminders queued" value={jobs.data.reminders_queued} />
              </div>
            ) : null}
          </CardContent>
          <ConfirmDialog
            open={confirmSweep}
            title="Process the queue now?"
            confirmLabel="Process queue"
            busy={sweeping}
            onCancel={() => setConfirmSweep(false)}
            onConfirm={() => void sweep()}
          >
            <p>
              Up to 20 queued emails and reminders are sent straight away, to real recipients where email is
              configured. Sent emails cannot be recalled.
            </p>
          </ConfirmDialog>
        </Card>
      )}

      {canAudit && (
        <Card className="bg-white">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle as="h2" className="text-base">Recent audit events (latest 50)</CardTitle>
            <Button size="sm" variant="secondary" onClick={() => void audit.reload()}>
              Refresh
            </Button>
          </CardHeader>
          <CardContent>
            {audit.isLoading ? (
              <LoadingState />
            ) : audit.error ? (
              <ErrorState error={audit.error} onRetry={audit.reload} />
            ) : (audit.data ?? []).length === 0 ? (
              <EmptyState title="No audit events yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-[var(--hm-ink-muted)]">
                    <tr>
                      <th scope="col" className="py-2 pr-4 font-semibold">When</th>
                      <th scope="col" className="py-2 pr-4 font-semibold">Action</th>
                      <th scope="col" className="py-2 pr-4 font-semibold">Resource</th>
                      <th scope="col" className="py-2 font-semibold">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hm-border-subtle)]">
                    {(audit.data ?? []).map((row) => (
                      <tr key={row.id}>
                        <td className="py-2 pr-4 text-xs text-[var(--hm-ink-muted)]">{formatDateTime(row.occurred_at)}</td>
                        <td className="py-2 pr-4">{formatStatus(row.action)}</td>
                        <td className="py-2 pr-4">{formatStatus(row.resource_type)}</td>
                        <td className="py-2">
                          <StatusBadge status={row.outcome} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
