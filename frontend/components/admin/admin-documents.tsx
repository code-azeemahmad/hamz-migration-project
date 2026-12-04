"use client";

import { useId, useState, type MouseEvent } from "react";
import { Download } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable, type DataColumn } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge, VisibilityBadge } from "@/components/ui/status-badge";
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
import { caseHref } from "@/components/admin/admin-cases";
import { bffClient, type BffDocument, type BffDocumentRequest } from "@/lib/bff-client";
import { useBffQuery } from "@/lib/hooks/use-bff-query";
import { usePagedQuery } from "@/lib/hooks/use-paged-query";
import { DOCUMENT_CATEGORIES, categoryLabel } from "@/lib/utilities/documents";
import { formatBytes, formatDate, formatDateTime, formatStatus } from "@/lib/utilities/format";

const DOCUMENT_STATUSES = ["AVAILABLE", "QUARANTINED", "PENDING_UPLOAD", "SUPERSEDED", "ARCHIVED"];

function downloadHref(documentId: string) {
  return `/api/admin/documents/${encodeURIComponent(documentId)}/download`;
}

export function AdminDocuments({ onOpenCase }: { onOpenCase: (caseId: string) => void }) {
  const { isAuthenticated, hasPermission } = useAuth();
  const ids = useId();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const canDownload = hasPermission("document:download");

  const requests = useBffQuery(() => bffClient.getAdminDocumentRequests(), [], isAuthenticated);
  const documents = usePagedQuery(
    ({ limit, offset }) =>
      bffClient.getAdminDocuments({
        category: category || undefined,
        status: status || undefined,
        limit,
        offset,
      }),
    [category, status],
    isAuthenticated,
  );

  const queue = (requests.data ?? []).filter((r) => r.status === "RECEIVED");

  const caseLink = (caseId: string, children: string) => (
    <a
      href={caseHref(caseId)}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        onOpenCase(caseId);
      }}
      className="font-semibold text-[var(--hm-primary)] underline underline-offset-2 hover:no-underline"
    >
      {children}
    </a>
  );

  const columns: DataColumn<BffDocument>[] = [
    {
      key: "file",
      header: "File",
      rowHeader: true,
      sortValue: (d) => d.original_filename,
      cell: (d) => (
        <span className="block max-w-[18rem] break-words font-medium text-[var(--hm-ink-body)]">
          {d.original_filename}
        </span>
      ),
    },
    {
      key: "category",
      header: "Category",
      sortValue: (d) => categoryLabel(d.document_category),
      cell: (d) => categoryLabel(d.document_category),
    },
    {
      key: "uploaded",
      header: "Uploaded",
      sortValue: (d) => d.created_at,
      cell: (d) => (
        <span className="whitespace-nowrap text-[var(--hm-ink-muted)]">
          {formatDate(d.created_at)}
          <span className="block text-xs">{formatBytes(d.file_size)}</span>
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (d) => formatStatus(d.document_status),
      cell: (d) => (
        <span className="flex flex-col items-start gap-1">
          <StatusBadge status={d.document_status} />
          <StatusBadge prefix="Scan" status={d.scan_status} />
        </span>
      ),
    },
    {
      key: "visibility",
      header: "Visible to",
      sortValue: (d) => (d.is_client_visible ? 1 : 0),
      cell: (d) => <VisibilityBadge clientVisible={d.is_client_visible} />,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (d) => (
        <span className="flex flex-wrap items-center gap-2">
          {d.case_id && caseLink(d.case_id, "Case")}
          {d.document_status === "AVAILABLE" && canDownload && (
            <a href={downloadHref(d.id)} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download<span className="sr-only"> {d.original_filename}</span>
            </a>
          )}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Documents"
        description="Review uploads against open requests and find client files. Downloads are logged."
      />
      <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

      <section aria-labelledby={`${ids}-queue`} className="space-y-4">
        <h2 id={`${ids}-queue`} className="font-sans text-lg font-semibold text-[var(--hm-ink-body)]">
          Awaiting review ({queue.length})
        </h2>
        <Card className="bg-white">
          <CardContent className="p-5 sm:p-6">
            {requests.isLoading ? (
              <LoadingState />
            ) : requests.error ? (
              <ErrorState error={requests.error} onRetry={requests.reload} />
            ) : queue.length === 0 ? (
              <EmptyState title="Review queue is clear" />
            ) : (
              <ul className="divide-y divide-[var(--hm-border-subtle)]">
                {queue.map((r) => (
                  <li key={r.id} className="space-y-2 py-4 text-sm first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-semibold text-[var(--hm-ink-body)]">{r.title}</h3>
                      <span className="text-xs text-[var(--hm-ink-muted)]">
                        Received {formatDateTime(r.updated_at)}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--hm-ink-muted)]">
                      {categoryLabel(r.category)}
                      {r.case_id && <> · {caseLink(r.case_id, "Open case")}</>}
                    </p>
                    {canDownload && <RequestFile request={r} />}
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
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby={`${ids}-files`} className="space-y-4">
        <h2 id={`${ids}-files`} className="font-sans text-lg font-semibold text-[var(--hm-ink-body)]">
          All files
        </h2>
        <div className="flex flex-wrap gap-3">
          <div>
            <label htmlFor={`${ids}-category`} className={labelClass}>
              Category
            </label>
            <select
              id={`${ids}-category`}
              className={fieldClass}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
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
            <select
              id={`${ids}-status`}
              className={fieldClass}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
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
        ) : documents.rows.length === 0 ? (
          <EmptyState title={documents.page > 0 ? "No more files" : "No files match these filters"} />
        ) : (
          <div className="space-y-3">
            <DataTable caption="All files" columns={columns} rows={documents.rows} rowKey={(d) => d.id} />
            <p className="text-xs text-[var(--hm-ink-muted)]">
              Newest first. Sorting a column reorders this page only.
            </p>
          </div>
        )}
        <Pagination
          label="Files"
          page={documents.page}
          pageSize={documents.pageSize}
          shown={documents.rows.length}
          hasNext={documents.hasNext}
          onPageChange={documents.setPage}
        />
      </section>
    </div>
  );
}

/**
 * The uploaded file for a request, so a reviewer can check it without leaving the queue.
 * Requests do not reference their file, so this finds the newest document linked back to the
 * request (documents carry document_request_id). The download route re-checks access and logs it.
 */
function RequestFile({ request }: { request: BffDocumentRequest }) {
  const { isAuthenticated } = useAuth();
  const files = useBffQuery(
    () =>
      bffClient.getAdminDocuments({
        applicantId: request.applicant_id,
        caseId: request.case_id ?? undefined,
        limit: 100,
      }),
    [request.id, request.applicant_id, request.case_id ?? null],
    isAuthenticated,
  );
  if (files.isLoading) return <p className="text-xs text-[var(--hm-ink-muted)]">Finding the uploaded file…</p>;
  const file = (files.data ?? []).find((d) => d.document_request_id === request.id);
  if (!file)
    return (
      <p className="text-xs text-[var(--hm-ink-muted)]">
        The uploaded file could not be found here; open the case to view it.
      </p>
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[var(--hm-ink-body)]">{file.original_filename}</span>
      <StatusBadge prefix="Scan" status={file.scan_status} />
      {file.document_status === "AVAILABLE" ? (
        <a href={downloadHref(file.id)} className={buttonVariants({ variant: "secondary", size: "sm" })}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Download<span className="sr-only"> {file.original_filename}</span>
        </a>
      ) : (
        <span className="text-xs text-[var(--hm-ink-muted)]">
          Not available to download yet ({formatStatus(file.document_status).toLowerCase()}).
        </span>
      )}
    </div>
  );
}
