"use client";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState, SectionHeader } from "@/components/workspace/workspace-ui";
import type { PortalData } from "@/components/portal/portal-data";
import { formatDate, formatDateTime, formatStatus } from "@/lib/utilities/format";

export function PortalCases({ data }: { data: PortalData }) {
  const { cases, enquiries } = data;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="My cases"
        description="The status and updates your practitioner has shared with you."
      />

      {cases.isLoading ? (
        <LoadingState />
      ) : cases.error ? (
        <ErrorState error={cases.error} onRetry={cases.reload} />
      ) : (cases.data ?? []).length === 0 ? (
        <EmptyState title="No cases yet">
          Your case will appear here once our team has reviewed your enquiry.
        </EmptyState>
      ) : (
        (cases.data ?? []).map((c) => {
          const updates = c.events.filter((e) => e.is_client_visible);
          return (
            <Card key={c.id} className="bg-white">
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[var(--hm-gold-deep)]">{c.case_reference}</p>
                  <CardTitle className="text-lg">
                    Subclass {c.visa_subclass_code} · {c.title}
                  </CardTitle>
                  <p className="mt-1 text-xs text-[var(--hm-ink-muted)]">Opened {formatDate(c.created_at)}</p>
                </div>
                <Badge variant="gold">{formatStatus(c.client_visible_status)}</Badge>
              </CardHeader>
              <CardContent>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--hm-ink-muted)]">
                  Updates
                </h3>
                {updates.length === 0 ? (
                  <p className="mt-2 text-sm text-[var(--hm-ink-muted)]">No updates yet.</p>
                ) : (
                  <ol className="mt-3 space-y-3 border-l-2 border-[var(--hm-gold-soft)] pl-4">
                    {updates.map((e) => (
                      <li key={e.id} className="text-sm">
                        <p className="text-[var(--hm-ink-body)]">{e.summary}</p>
                        <p className="text-xs text-[var(--hm-ink-muted)]">{formatDateTime(e.created_at)}</p>
                      </li>
                    ))}
                  </ol>
                )}
              </CardContent>
            </Card>
          );
        })
      )}

      {(enquiries.data ?? []).length > 0 && (
        <Card className="bg-white">
          <CardHeader>
            <CardTitle className="text-base">My enquiries</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {(enquiries.data ?? []).map((enq) => (
              <div
                key={enq.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--hm-border-subtle)] p-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[var(--hm-primary)]">{formatStatus(enq.category)}</p>
                  {enq.message && <p className="truncate text-xs text-[var(--hm-ink-muted)]">{enq.message}</p>}
                </div>
                <Badge>{formatStatus(enq.status)}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
