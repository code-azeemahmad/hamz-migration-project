"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState, fieldClass, labelClass } from "@/components/workspace/workspace-ui";
import type { BffError, BffMessage } from "@/lib/bff-client";
import { useBffQuery } from "@/lib/hooks/use-bff-query";
import { formatDateTime } from "@/lib/utilities/format";
import { cn } from "@/lib/utilities/cn";

type Result<T> = Promise<{ data: T | null; error: BffError | null }>;

export const MESSAGE_MAX_LENGTH = 4000;

export interface MessageThreadProps {
  caseId: string;
  /** Which side of the conversation is viewing: their own messages align right. */
  viewer: "APPLICANT" | "STAFF";
  load: (caseId: string) => Result<BffMessage[]>;
  send: (caseId: string, body: string) => Result<BffMessage>;
  markRead: (caseId: string) => Result<{ marked_read: number }>;
  /** Called after unread messages were marked read, e.g. to refresh a badge. */
  onRead?: () => void;
  canSend?: boolean;
  /** Short explanation shown above the composer. */
  composerHint?: string;
}

/**
 * Applicant-visible case conversation. Messages are held only in React state; nothing
 * is written to browser storage. Text is rendered as text (never as HTML).
 */
export function MessageThread({
  caseId,
  viewer,
  load,
  send,
  markRead,
  onRead,
  canSend = true,
  composerHint,
}: MessageThreadProps) {
  const id = useId();
  const thread = useBffQuery(() => load(caseId), [caseId]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const markedFor = useRef<string | null>(null);
  const messages = thread.data ?? [];

  const unreadFromOtherSide = messages.some((m) =>
    viewer === "APPLICANT"
      ? m.sender_role === "STAFF" && !m.read_by_applicant_at
      : m.sender_role === "APPLICANT" && !m.read_by_staff_at
  );

  // Mark the other side's messages read once they have been displayed.
  useEffect(() => {
    if (!unreadFromOtherSide) return;
    const key = `${caseId}:${messages.length}`;
    if (markedFor.current === key) return;
    markedFor.current = key;
    void markRead(caseId).then((res) => {
      if (!res.error && (res.data?.marked_read ?? 0) > 0) onRead?.();
    });
  }, [caseId, messages.length, unreadFromOtherSide, markRead, onRead]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setSendError(null);
    const res = await send(caseId, body);
    setSending(false);
    if (res.error) {
      setSendError(res.error.detail || "Your message could not be sent.");
      return;
    }
    setDraft("");
    await thread.reload();
  };

  return (
    <div className="space-y-4">
      {thread.isLoading ? (
        <LoadingState label="Loading messages…" />
      ) : thread.error ? (
        <ErrorState error={thread.error} onRetry={thread.reload} />
      ) : messages.length === 0 ? (
        <p className="rounded-md bg-[var(--hm-bg-subtle)] p-4 text-sm text-[var(--hm-ink-muted)]">
          No messages yet.
        </p>
      ) : (
        <ol aria-label="Messages" className="max-h-[28rem] space-y-3 overflow-y-auto pr-1">
          {messages.map((m) => {
            const mine = m.sender_role === viewer;
            return (
              <li key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                <article
                  aria-label={`Message from ${m.sender_name}`}
                  className={cn(
                    "max-w-[85%] rounded-lg border p-3 text-sm",
                    mine
                      ? "border-[var(--hm-primary)]/20 bg-[var(--hm-primary)] text-white"
                      : "border-[var(--hm-border-subtle)] bg-white text-[var(--hm-ink-body)]"
                  )}
                >
                  <p className={cn("text-xs", mine ? "text-white/75" : "text-[var(--hm-ink-muted)]")}>
                    {mine ? "You" : m.sender_name} · {formatDateTime(m.created_at)}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p>
                </article>
              </li>
            );
          })}
        </ol>
      )}

      {canSend && (
        <form onSubmit={submit} className="space-y-2 border-t border-[var(--hm-border-subtle)] pt-4">
          <label htmlFor={`${id}-body`} className={labelClass}>
            Write a message
          </label>
          {composerHint && <p className="text-xs text-[var(--hm-ink-muted)]">{composerHint}</p>}
          <textarea
            id={`${id}-body`}
            rows={3}
            maxLength={MESSAGE_MAX_LENGTH}
            className={fieldClass}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          {sendError && (
            <p role="alert" className="text-xs text-[var(--hm-danger-fg)]">
              {sendError}
            </p>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[var(--hm-ink-muted)]">
              {draft.length}/{MESSAGE_MAX_LENGTH}
            </span>
            <Button type="submit" size="sm" disabled={sending || !draft.trim()}>
              {sending ? "Sending…" : "Send message"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
