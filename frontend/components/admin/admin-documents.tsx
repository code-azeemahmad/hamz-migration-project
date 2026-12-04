"use client";

import { useId, useState } from "react";
import { Download } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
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
import { DocumentRequestReview } from "@/components/admin/document-request-review";
import { bffClient } from "@/lib/bff-client";
import { useBffQuery } from "@/lib/hooks/use-bff-query";
import { DOCUMENT_CATEGORIES, categoryLabel } from "@/lib/utilities/documents";
import { formatBytes, formatDate, formatDateTime, formatStatus } from "@/lib/utilities/format";

const DOCUMENT_STATUSES = ["AVAILABLE", "QUARANTINED", "PENDING_UPLOAD", "SUPERSEDED", "ARCHIVED"];

export function AdminDocuments({ onOpenCase }: { onOpenCase: (caseId: string) => void }) {
  const { isAuthenticated, hasPermission } = useAuth();
  const ids = useId();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");

  const requests = useBffQuery(() => bffClient.getAdminDocumentRequests(), [], isAuthenticated);
  const documents = useBffQuery(
    () => bffClient.getAdminDocuments({ category: category || undefined, status: status || undefined, limit: 100 }),
    [category, status],
    isAuthenticated
  );

  const queue = (requests.data ?? []).filter((r) => r.status === "RECEIVED");

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Documents"
        description="Review uploads against open requests and find client files. Downloads are logged."
      />
      <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

      <Card className="bg-white">
        <CardHeader>
          <CardTitle className="text-base">Awaiting review ({queue.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {requests.isLoading ? (
            <LoadingState />
          ) : requests.error ? (
            <ErrorState error={requests.error} onRetry={requests.reload} />
          ) : queue.length === 0 ? (
            <EmptyState title="Review queue is clear" />
          ) : (
            queue.map((r) => (
              <div key={r.id} className="rounded-lg border border-[var(--hm-border-subtle)] p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--hm-primary)]">{r.title}</span>
                  <span className="text-xs text-[var(--hm-ink-muted)]">received {formatDateTime(r.updated_at)}</span>
                </div>
                <p className="text-xs text-[var(--hm-ink-muted)]">{categoryLabel(r.category)}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {r.case_id && (
                    <Button size="sm" variant="ghost" onClick={() => onOpenCase(r.case_id as string)}>
                      Open case to view the file
                    </Button>
                  )}
                </div>
                {hasPermission("document:review") && (
                  <DocumentRequestReview
                    request={r}
                    onReviewed={async (message) => {
                      setNotice({ tone: "success", message });
                      await Promise.all([requests.reload(), documents.reload()]);
                    }}
                    onError={(message) => setNotice({ tone: "error", message })}
                  />
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card className="bg-white">
        <CardHeader>
          <CardTitle className="text-base">All files</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <div>
              <label htmlFor={`${ids}-category`} className={labelClass}>
                Category
              </label>
              <select id={`${ids}-category`} className={fieldClass} value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">All categories</option>
                {DOCUMENT_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${ids}-status`} className={labelClass}>
                Status
              </label>
              <select id={`${ids}-status`} className={fieldClass} value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">All statuses</option>
                {DOCUMENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {formatStatus(s)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {documents.isLoading ? (
            <LoadingState />
          ) : documents.error ? (
            <ErrorState error={documents.error} onRetry={documents.reload} />
          ) : (documents.data ?? []).length === 0 ? (
            <EmptyState title="No files match these filters" />
          ) : (
            <ul className="space-y-2">
              {(documents.data ?? []).map((d) => (
                <li
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--hm-border-subtle)] p-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[var(--hm-primary)]">{d.original_filename}</p>
                    <p className="text-xs text-[var(--hm-ink-muted)]">
                      {categoryLabel(d.document_category)} · {formatBytes(d.file_size)} · {formatDate(d.created_at)}
                      {d.is_client_visible ? "" : " · staff only"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={d.scan_status === "CLEAN" ? "success" : "warning"}>
                      Scan: {formatStatus(d.scan_status)}
                    </Badge>
                    {d.case_id && (
                      <Button size="sm" variant="ghost" onClick={() => onOpenCase(d.case_id as string)}>
                        Case
                      </Button>
                    )}
                    {d.document_status === "AVAILABLE" && hasPermission("document:download") && (
                      <a
                        href={`/api/admin/documents/${encodeURIComponent(d.id)}/download`}
                        className={buttonVariants({ variant: "secondary", size: "sm" })}
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Download
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
