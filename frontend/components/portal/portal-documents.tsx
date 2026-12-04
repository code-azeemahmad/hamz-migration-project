"use client";

import { useId, useState } from "react";
import { Download, Upload } from "lucide-react";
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
import { OPEN_REQUEST_STATUSES, type PortalData } from "@/components/portal/portal-data";
import { bffClient, type BffDocumentRequest } from "@/lib/bff-client";
import {
  ACCEPTED_UPLOAD_EXTENSIONS,
  DOCUMENT_CATEGORIES,
  categoryLabel,
  precheckUpload,
} from "@/lib/utilities/documents";
import { cn } from "@/lib/utilities/cn";
import { formatBytes, formatDate, formatStatus } from "@/lib/utilities/format";

const SCAN_LABELS: Record<string, string> = {
  CLEAN: "Checked",
  QUEUED: "Being checked",
  SCANNING: "Being checked",
  PENDING_UPLOAD: "Uploading",
  INFECTED: "Blocked",
  REJECTED: "Blocked",
  SCAN_ERROR: "Check failed",
};

export function PortalDocuments({ data }: { data: PortalData }) {
  const { documents, requests, cases } = data;
  const [notice, setNotice] = useState<Notice | null>(null);
  const [activeRequest, setActiveRequest] = useState<BffDocumentRequest | null>(null);
  const [showGeneralUpload, setShowGeneralUpload] = useState(false);

  const refresh = async () => {
    await Promise.all([documents.reload(), requests.reload()]);
  };

  const onUploaded = async (message: string) => {
    setNotice({ tone: "success", message });
    setActiveRequest(null);
    setShowGeneralUpload(false);
    await refresh();
  };

  const allRequests = requests.data ?? [];
  const open = allRequests.filter((r) => OPEN_REQUEST_STATUSES.has(r.status));
  const closed = allRequests.filter((r) => !OPEN_REQUEST_STATUSES.has(r.status));

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Documents"
        description="Upload the documents your practitioner asks for. Every file is checked for malware and stored privately."
        actions={
          <Button size="sm" onClick={() => setShowGeneralUpload((v) => !v)}>
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Upload a document
          </Button>
        }
      />
      <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

      {showGeneralUpload && (
        <Card className="bg-white">
          <CardHeader>
            <CardTitle as="h2" className="text-base">Upload a document</CardTitle>
          </CardHeader>
          <CardContent>
            <UploadForm
              cases={(cases.data ?? []).map((c) => ({ id: c.id, label: `${c.case_reference} · ${c.title}` }))}
              onCancel={() => setShowGeneralUpload(false)}
              onUploaded={onUploaded}
              onError={(message) => setNotice({ tone: "error", message })}
            />
          </CardContent>
        </Card>
      )}

      <Card className="bg-white">
        <CardHeader>
          <CardTitle as="h2" className="text-base">Requested from you</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {requests.isLoading ? (
            <LoadingState />
          ) : requests.error ? (
            <ErrorState error={requests.error} onRetry={requests.reload} />
          ) : open.length === 0 ? (
            <EmptyState title="Nothing requested right now" />
          ) : (
            open.map((r) => (
              <div key={r.id} className="rounded-lg border border-[var(--hm-border-subtle)] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[var(--hm-primary)]">{r.title}</p>
                    <p className="text-xs text-[var(--hm-ink-muted)]">
                      {categoryLabel(r.category)}
                      {r.due_at ? ` · Due ${formatDate(r.due_at)}` : ""}
                    </p>
                    {r.instructions && <p className="mt-2 text-sm text-[var(--hm-ink-body)]">{r.instructions}</p>}
                    {r.status === "REJECTED" && r.rejection_reason && (
                      <p className="mt-2 rounded-md bg-[var(--hm-danger-bg)] p-2 text-sm text-[var(--hm-danger-fg)]">
                        Please upload again: {r.rejection_reason}
                      </p>
                    )}
                  </div>
                  <Badge variant={r.status === "REJECTED" ? "danger" : "warning"}>
                    {r.status === "REJECTED" ? "Needs re-upload" : "Requested"}
                  </Badge>
                </div>
                {activeRequest?.id === r.id ? (
                  <div className="mt-4 border-t border-[var(--hm-border-subtle)] pt-4">
                    <UploadForm
                      request={r}
                      onCancel={() => setActiveRequest(null)}
                      onUploaded={onUploaded}
                      onError={(message) => setNotice({ tone: "error", message })}
                    />
                  </div>
                ) : (
                  <Button size="sm" className="mt-3" onClick={() => setActiveRequest(r)}>
                    Upload for this request
                  </Button>
                )}
              </div>
            ))
          )}
          {closed.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-xs font-medium text-[var(--hm-ink-muted)]">
                Completed requests ({closed.length})
              </summary>
              <ul className="mt-2 space-y-1">
                {closed.map((r) => (
                  <li key={r.id} className="flex justify-between gap-2 text-xs">
                    <span>{r.title}</span>
                    <span className="text-[var(--hm-ink-muted)]">{formatStatus(r.status)}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </CardContent>
      </Card>

      <Card className="bg-white">
        <CardHeader>
          <CardTitle as="h2" className="text-base">My uploaded documents</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {documents.isLoading ? (
            <LoadingState />
          ) : documents.error ? (
            <ErrorState error={documents.error} onRetry={documents.reload} />
          ) : (documents.data ?? []).length === 0 ? (
            <EmptyState title="No documents uploaded yet" />
          ) : (
            (documents.data ?? []).map((doc) => (
              <div
                key={doc.id}
                className="flex flex-col justify-between gap-3 rounded-lg border border-[var(--hm-border-subtle)] p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--hm-primary)]">{doc.original_filename}</p>
                  <p className="text-xs text-[var(--hm-ink-muted)]">
                    {categoryLabel(doc.document_category)} · {formatBytes(doc.file_size)} · Uploaded{" "}
                    {formatDate(doc.created_at)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={doc.scan_status === "CLEAN" ? "success" : "warning"}>
                    {SCAN_LABELS[doc.scan_status] ?? formatStatus(doc.scan_status)}
                  </Badge>
                  {doc.document_status === "AVAILABLE" ? (
                    <a
                      href={`/api/applicant/documents/${encodeURIComponent(doc.id)}/download`}
                      className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Download
                    </a>
                  ) : (
                    <span className="text-xs text-[var(--hm-ink-muted)]">{formatStatus(doc.document_status)}</span>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function UploadForm({
  request,
  cases = [],
  onCancel,
  onUploaded,
  onError,
}: {
  request?: BffDocumentRequest;
  cases?: { id: string; label: string }[];
  onCancel: () => void;
  onUploaded: (message: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const ids = useId();
  const [category, setCategory] = useState(request?.category ?? "IDENTITY");
  const [caseId, setCaseId] = useState(request?.case_id ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = precheckUpload(file);
    if (problem) {
      setFieldError(problem);
      return;
    }
    setFieldError(null);
    setSubmitting(true);
    const form = new FormData();
    form.append("file", file as File);
    form.append("category", category);
    if (caseId) form.append("case_id", caseId);
    if (request) form.append("document_request_id", request.id);
    const res = await bffClient.uploadApplicantDocument(form);
    setSubmitting(false);
    if (res.error) {
      onError(res.error.detail || "The upload was not accepted.");
      return;
    }
    await onUploaded(`"${(file as File).name}" uploaded. We will review it shortly.`);
  };

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-3" noValidate>
      {!request && (
        <>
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
              {DOCUMENT_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${ids}-case`} className={labelClass}>
              Case (optional)
            </label>
            <select id={`${ids}-case`} className={fieldClass} value={caseId} onChange={(e) => setCaseId(e.target.value)}>
              <option value="">Not linked to a case</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </>
      )}
      <div className={request ? "sm:col-span-3" : undefined}>
        <label htmlFor={`${ids}-file`} className={labelClass}>
          File (PDF, PNG, JPG or DOCX, up to 25 MB)
        </label>
        <input
          id={`${ids}-file`}
          type="file"
          accept={ACCEPTED_UPLOAD_EXTENSIONS.join(",")}
          aria-invalid={fieldError ? true : undefined}
          aria-describedby={fieldError ? `${ids}-error` : undefined}
          className="mt-1 w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-[var(--hm-primary)] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        {fieldError && (
          <p id={`${ids}-error`} className="mt-1 text-xs text-[var(--hm-danger-fg)]">
            {fieldError}
          </p>
        )}
      </div>
      <div className="flex gap-2 sm:col-span-3">
        <Button type="submit" size="sm" disabled={submitting}>
          {submitting ? "Uploading and checking…" : "Upload"}
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={onCancel} disabled={submitting}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
