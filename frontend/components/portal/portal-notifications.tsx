"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  NoticeBanner,
  SectionHeader,
  type Notice,
} from "@/components/workspace/workspace-ui";
import type { PortalData } from "@/components/portal/portal-data";
import { bffClient } from "@/lib/bff-client";
import { cn } from "@/lib/utilities/cn";
import { formatDateTime, formatStatus } from "@/lib/utilities/format";

export function PortalNotifications({ data }: { data: PortalData }) {
  const { notifications } = data;
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const markRead = async (id: string) => {
    setBusyId(id);
    const res = await bffClient.markNotificationRead(id);
    setBusyId(null);
    if (res.error) {
      setNotice({ tone: "error", message: res.error.detail });
      return;
    }
    await notifications.reload();
  };

  const list = notifications.data ?? [];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Notifications"
        description="Messages we have sent you about your account, documents and appointments."
      />
      <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />
      {notifications.isLoading ? (
        <LoadingState />
      ) : notifications.error ? (
        <ErrorState error={notifications.error} onRetry={notifications.reload} />
      ) : list.length === 0 ? (
        <EmptyState title="No notifications yet" />
      ) : (
        <ul className="space-y-3">
          {list.map((n) => (
            <li
              key={n.id}
              className={cn(
                "rounded-lg border bg-white p-4",
                n.read_at ? "border-[var(--hm-border-subtle)]" : "border-[var(--hm-gold-soft)]"
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[var(--hm-primary)]">
                  {n.subject || formatStatus(n.template_code)}
                </p>
                <span className="text-xs text-[var(--hm-ink-muted)]">{formatDateTime(n.created_at)}</span>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <Badge>{n.read_at ? "Read" : "New"}</Badge>
                {!n.read_at && (
                  <Button size="sm" variant="secondary" disabled={busyId === n.id} onClick={() => void markRead(n.id)}>
                    Mark as read
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
