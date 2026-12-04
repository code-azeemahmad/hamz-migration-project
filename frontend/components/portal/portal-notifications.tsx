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
import type { PortalTab } from "@/components/portal/applicant-portal";
import { bffClient } from "@/lib/bff-client";
import { cn } from "@/lib/utilities/cn";
import { formatDateTime, formatStatus } from "@/lib/utilities/format";

/** The portal section a notification is about, from its template (no item link is stored). */
function sectionFor(templateCode: string): { tab: PortalTab; label: string } | null {
  if (templateCode.startsWith("APPOINTMENT_")) return { tab: "appointments", label: "View appointments" };
  if (templateCode.startsWith("DOCUMENT_")) return { tab: "documents", label: "View documents" };
  if (templateCode === "NEW_MESSAGE") return { tab: "messages", label: "Read messages" };
  return null;
}

export function PortalNotifications({
  data,
  onNavigate,
}: {
  data: PortalData;
  onNavigate: (tab: PortalTab) => void;
}) {
  const { notifications } = data;
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  // No bulk endpoint exists yet, so each unread notification is marked in turn
  // (API dependency recorded in docs/15). Stops at the first failure.
  const markAllRead = async () => {
    setMarkingAll(true);
    const unread = (notifications.data ?? []).filter((n) => !n.read_at);
    let done = 0;
    for (const n of unread) {
      const res = await bffClient.markNotificationRead(n.id);
      if (res.error) {
        setNotice({ tone: "error", message: `Marked ${done} of ${unread.length}. ${res.error.detail}` });
        break;
      }
      done += 1;
    }
    if (done === unread.length) {
      setNotice({ tone: "success", message: `Marked ${done} notification${done === 1 ? "" : "s"} as read.` });
    }
    setMarkingAll(false);
    await notifications.reload();
  };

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
  const unreadCount = list.filter((n) => !n.read_at).length;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Notifications"
        description="Messages we have sent you about your account, documents and appointments."
        actions={
          unreadCount > 0 && (
            <Button variant="secondary" size="sm" loading={markingAll} onClick={() => void markAllRead()}>
              Mark all as read
            </Button>
          )
        }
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
          {list.map((n) => {
            const subject = n.subject || formatStatus(n.template_code);
            const target = sectionFor(n.template_code);
            return (
              <li
                key={n.id}
                className={cn(
                  "rounded-[var(--hm-radius-md)] border bg-white p-4",
                  n.read_at ? "border-[var(--hm-border-subtle)]" : "border-l-4 border-[var(--hm-border-subtle)] border-l-[var(--hm-primary)]"
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-[var(--hm-ink-body)]">
                    {!n.read_at && <Badge variant="primary" className="mr-2">New</Badge>}
                    {subject}
                  </p>
                  <span className="text-sm text-[var(--hm-ink-muted)]">{formatDateTime(n.created_at)}</span>
                </div>
                {(target || !n.read_at) && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {target && (
                      <Button size="sm" variant="secondary" onClick={() => onNavigate(target.tab)}>
                        {target.label}
                      </Button>
                    )}
                    {!n.read_at && (
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={busyId === n.id}
                        disabled={markingAll}
                        onClick={() => void markRead(n.id)}
                      >
                        Mark as read<span className="sr-only">: {subject}</span>
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
