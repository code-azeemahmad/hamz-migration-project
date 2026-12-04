"use client";

import { useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState, SectionHeader } from "@/components/workspace/workspace-ui";
import { bffClient, type BffMessageThreadSummary } from "@/lib/bff-client";
import { useBffQuery } from "@/lib/hooks/use-bff-query";
import { formatDateTime } from "@/lib/utilities/format";

/** Client message inbox. The backend limits consultants to threads on their assigned cases. */
export function AdminMessages({
  threads,
  onOpenCase,
}: {
  threads: ReturnType<typeof useMessageThreads>;
  onOpenCase: (caseId: string) => void;
}) {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const all = threads.data ?? [];
  const visible = unreadOnly ? all.filter((t) => t.unread_count > 0) : all;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Client messages"
        description="Conversations clients can see. Open a case to read and reply."
        actions={
          <label className="flex items-center gap-2 text-sm text-[var(--hm-ink-body)]">
            <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} />
            Unread only
          </label>
        }
      />
      {threads.isLoading ? (
        <LoadingState />
      ) : threads.error ? (
        <ErrorState error={threads.error} onRetry={threads.reload} />
      ) : visible.length === 0 ? (
        <EmptyState title={unreadOnly ? "No unread messages" : "No conversations yet"} />
      ) : (
        <ul className="space-y-3">
          {visible.map((t) => (
            <ThreadRow key={t.case_id} thread={t} onOpen={() => onOpenCase(t.case_id)} />
          ))}
        </ul>
      )}
    </div>
  );
}

function ThreadRow({ thread, onOpen }: { thread: BffMessageThreadSummary; onOpen: () => void }) {
  return (
    <li>
      <Card className="bg-white">
        <CardContent className="p-0">
          <button
            type="button"
            onClick={onOpen}
            className="flex w-full flex-wrap items-center justify-between gap-2 p-4 text-left"
          >
            <span>
              <span className="block text-sm font-semibold text-[var(--hm-primary)]">
                {thread.applicant_name}
              </span>
              <span className="block text-xs text-[var(--hm-ink-muted)]">
                {thread.case_reference} · last message {formatDateTime(thread.last_message_at)}
              </span>
            </span>
            {thread.unread_count > 0 ? (
              <Badge variant="gold">{thread.unread_count} unread</Badge>
            ) : (
              <Badge>Read</Badge>
            )}
          </button>
        </CardContent>
      </Card>
    </li>
  );
}

export function useMessageThreads() {
  const { isAuthenticated, hasPermission } = useAuth();
  return useBffQuery(
    () => bffClient.getAdminMessageThreads({ limit: 100 }),
    [],
    isAuthenticated && hasPermission("message:read")
  );
}
