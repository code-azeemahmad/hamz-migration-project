"use client";

import type { ReactNode } from "react";
import { ArrowRight, CalendarDays, CircleCheck, FileUp, MessageSquare } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CaseProgress } from "@/components/portal/case-progress";
import { EmptyState, ErrorState, LoadingState } from "@/components/workspace/workspace-ui";
import { OPEN_REQUEST_STATUSES, upcomingAppointments, type PortalData } from "@/components/portal/portal-data";
import type { PortalTab } from "@/components/portal/applicant-portal";
import { caseStatusInfo } from "@/lib/utilities/case-status";
import { formatDateTime, formatStatus } from "@/lib/utilities/format";

/*
 * The overview answers the four questions an applicant comes with (progressive
 * disclosure: the detail stays in each section):
 *   1. Where do things stand?   2. What has happened?
 *   3. What do you need from me?   4. What happens next?
 * Everything shown comes from the applicant's own client-visible data.
 */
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
  const unreadMessages = data.unreadMessages.data?.unread_count ?? 0;
  const updates = cases
    .flatMap((c) => c.events.filter((e) => e.is_client_visible).map((e) => ({ ...e, caseRef: c.case_reference })))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 3);

  const todo: Array<{ key: string; icon: ReactNode; text: ReactNode; action: ReactNode }> = [
    ...openRequests.map((r) => ({
      key: r.id,
      icon: <FileUp className="h-5 w-5" aria-hidden="true" />,
      text: (
        <>
          <span className="font-semibold">{r.title}</span>
          <span className="block text-[var(--hm-ink-muted)]">
            {r.status === "REJECTED"
              ? "Please upload this again"
              : r.due_at
                ? `Please upload by ${formatDateTime(r.due_at)}`
                : "Please upload this document"}
          </span>
        </>
      ),
      action: (
        <Button size="sm" variant="secondary" onClick={() => onNavigate("documents")}>
          Upload<span className="sr-only"> {r.title}</span>
        </Button>
      ),
    })),
    ...(unreadMessages > 0
      ? [
          {
            key: "messages",
            icon: <MessageSquare className="h-5 w-5" aria-hidden="true" />,
            text: (
              <span className="font-semibold">
                {unreadMessages} unread message{unreadMessages === 1 ? "" : "s"} from your agent
              </span>
            ),
            action: (
              <Button size="sm" variant="secondary" onClick={() => onNavigate("messages")}>
                Read
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-2xl font-semibold text-[var(--hm-primary)] sm:text-3xl">
          Welcome{user ? `, ${user.full_name}` : ""}
        </h1>
        <p className="mt-1 text-base text-[var(--hm-ink-secondary)]">
          Where your matter stands, and anything you need to do.
        </p>
      </div>

      {data.cases.error && <ErrorState error={data.cases.error} onRetry={data.cases.reload} />}

      {/* 3. What we need from you: first, because it is the only part that needs action. */}
      <section aria-labelledby="todo-heading">
        <Card className={todo.length > 0 ? "border-2 border-[var(--hm-warning-border)] bg-white" : "bg-white"}>
          <CardContent className="p-5 sm:p-6">
            <h2 id="todo-heading" className="font-sans text-lg font-semibold text-[var(--hm-ink-body)]">
              What we need from you
            </h2>
            {data.requests.isLoading ? (
              <LoadingState />
            ) : todo.length === 0 ? (
              <p className="mt-3 flex items-center gap-2 text-sm text-[var(--hm-ink-body)]">
                <CircleCheck className="h-5 w-5 text-[var(--hm-success-fg)]" aria-hidden="true" />
                Nothing right now. We&apos;ll let you know if we need anything.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--hm-border-subtle)]">
                {todo.map((item) => (
                  <li key={item.key} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <span className="flex items-start gap-3">
                      <span className="mt-0.5 text-[var(--hm-warning-fg)]">{item.icon}</span>
                      <span>{item.text}</span>
                    </span>
                    {item.action}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>

      {/* 1. Where things stand, and 4. what happens next, per case. */}
      <section aria-labelledby="status-heading" className="space-y-4">
        <h2 id="status-heading" className="font-sans text-lg font-semibold text-[var(--hm-ink-body)]">
          Where things stand
        </h2>
        {data.cases.isLoading ? (
          <LoadingState />
        ) : cases.length === 0 ? (
          <EmptyState title="No case yet">
            Once your agent opens a case for you, its progress appears here. To get started,{" "}
            <button type="button" className="font-semibold text-[var(--hm-primary)] underline" onClick={onBook}>
              book a consultation
            </button>
            .
          </EmptyState>
        ) : (
          cases.map((c) => {
            const info = caseStatusInfo(c.client_visible_status);
            return (
              <Card key={c.id} className="bg-white">
                <CardContent className="space-y-5 p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[var(--hm-gold-deep)]">{c.case_reference}</p>
                      <h3 className="font-editorial text-xl font-semibold text-[var(--hm-primary)]">
                        Subclass {c.visa_subclass_code} · {c.title}
                      </h3>
                    </div>
                    <Badge variant={info.tone === "neutral" ? "neutral" : info.tone}>{info.label}</Badge>
                  </div>
                  <p className="text-base text-[var(--hm-ink-body)]">{info.summary}</p>
                  <CaseProgress status={c.client_visible_status} />
                  <div className="rounded-[var(--hm-radius-md)] bg-[var(--hm-sage)] p-4 text-sm text-[var(--hm-ink-body)]">
                    <p className="font-semibold">What happens next</p>
                    <p className="mt-1">{info.next}</p>
                    <p className="mt-2 text-[var(--hm-ink-muted)]">General guidance. Your agent will confirm the details for your matter.</p>
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Next appointment */}
        <section aria-labelledby="next-heading">
          <Card className="h-full bg-white">
            <CardContent className="flex h-full flex-col gap-3 p-5 sm:p-6">
              <h2 id="next-heading" className="font-sans text-lg font-semibold text-[var(--hm-ink-body)]">
                Your next consultation
              </h2>
              {data.appointments.isLoading ? (
                <LoadingState />
              ) : next ? (
                <div className="flex items-start gap-3 text-sm">
                  <CalendarDays className="mt-0.5 h-5 w-5 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                  <div>
                    <p className="font-semibold text-[var(--hm-ink-body)]">
                      {formatDateTime(next.effective_starts_at || next.starts_at, next.applicant_timezone)}
                    </p>
                    <p className="text-[var(--hm-ink-muted)]">
                      {[next.consultation_type_name, formatStatus(next.meeting_mode), next.consultant_name && `with ${next.consultant_name}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {next.status === "PENDING" && (
                      <p className="mt-1 text-[var(--hm-ink-muted)]">Waiting for your agent to confirm.</p>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[var(--hm-ink-body)]">Nothing booked.</p>
              )}
              <div className="mt-auto flex flex-wrap gap-2 pt-2">
                {next ? (
                  <Button size="sm" variant="secondary" onClick={() => onNavigate("appointments")}>
                    View appointments
                  </Button>
                ) : (
                  <Button size="sm" onClick={onBook}>
                    Book a consultation
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </section>

        {/* 2. What has happened */}
        <section aria-labelledby="updates-heading">
          <Card className="h-full bg-white">
            <CardContent className="flex h-full flex-col gap-3 p-5 sm:p-6">
              <h2 id="updates-heading" className="font-sans text-lg font-semibold text-[var(--hm-ink-body)]">
                Recent updates
              </h2>
              {updates.length === 0 ? (
                <p className="text-sm text-[var(--hm-ink-body)]">No updates yet.</p>
              ) : (
                <ol className="space-y-3 border-l-2 border-[var(--hm-gold-soft)] pl-4">
                  {updates.map((e) => (
                    <li key={e.id} className="text-sm">
                      <p className="text-[var(--hm-ink-body)]">{e.summary}</p>
                      <p className="text-[var(--hm-ink-muted)]">
                        {formatDateTime(e.created_at)}
                        {cases.length > 1 && ` · ${e.caseRef}`}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
              {cases.length > 0 && (
                <div className="mt-auto pt-2">
                  <Button size="sm" variant="link" onClick={() => onNavigate("cases")}>
                    All updates
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
  );
}
