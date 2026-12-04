"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Download, Lock, MessageSquare, Pin } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/dialog";
import { StatusBadge, VisibilityBadge } from "@/components/ui/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  NoticeBanner,
  fieldClass,
  labelClass,
  type Notice,
} from "@/components/workspace/workspace-ui";
import { DocumentRequestReview } from "@/components/admin/document-request-review";
import { MessageThread } from "@/components/workspace/message-thread";
import {
  bffClient,
  type BffCaseInternalDetail,
  type BffStaffMember,
  type BffTask,
} from "@/lib/bff-client";
import { useBffQuery } from "@/lib/hooks/use-bff-query";
import { DOCUMENT_CATEGORIES, categoryLabel } from "@/lib/utilities/documents";
import { formatBytes, formatDate, formatDateTime, formatStatus } from "@/lib/utilities/format";
import {
  CASE_CLIENT_STATUSES,
  CASE_INTERNAL_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type TaskPriority,
  type TaskStatus,
} from "@/lib/utilities/staff-options";

export function AdminCaseDetail({
  caseId,
  staff,
  consultants,
}: {
  caseId: string;
  staff: BffStaffMember[];
  consultants: BffStaffMember[];
}) {
  const { isAuthenticated, hasPermission } = useAuth();
  const [notice, setNotice] = useState<Notice | null>(null);
  const detail = useBffQuery(() => bffClient.getAdminCase(caseId), [caseId], isAuthenticated);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loadedId = detail.data?.id;

  // When a case opens, move focus to its title so keyboard and screen-reader users start there.
  useEffect(() => {
    if (!loadedId) return;
    headingRef.current?.focus();
    window.scrollTo?.({ top: 0 });
  }, [loadedId]);

  const ok = async (message: string) => {
    setNotice({ tone: "success", message });
    await detail.reload();
  };
  const fail = (message: string) => setNotice({ tone: "error", message });

  if (detail.isLoading && !detail.data) return <LoadingState />;
  if (detail.error) return <ErrorState error={detail.error} onRetry={detail.reload} />;
  const c = detail.data;
  if (!c) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[var(--hm-gold-deep)]">{c.case_reference}</p>
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="font-editorial text-2xl font-semibold text-[var(--hm-primary)] focus:outline-none"
          >
            Subclass {c.visa_subclass_code} · {c.title}
          </h1>
          <p className="mt-1 text-sm text-[var(--hm-ink-muted)]">
            {c.applicant_name || "Applicant"} {c.applicant_email ? `· ${c.applicant_email}` : ""} · Consultant:{" "}
            {c.consultant_name || "Unassigned"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusBadge prefix="Internal" status={c.internal_status} />
          <StatusBadge prefix="Client sees" status={c.client_visible_status} />
          {c.legal_hold && <Badge variant="placeholder">Legal hold</Badge>}
        </div>
      </div>
      <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

      <div className="grid gap-6 xl:grid-cols-2">
        {hasPermission("case:manage") && <StatusForm c={c} onDone={ok} onError={fail} />}
        {hasPermission("case:manage") && (
          <AssignForm c={c} consultants={consultants} onDone={ok} onError={fail} />
        )}
      </div>

      <Card className="bg-white">
        <CardHeader>
          <CardTitle as="h2" className="text-base">Timeline</CardTitle>
        </CardHeader>
        <CardContent>
          {c.events.length === 0 ? (
            <p className="text-sm text-[var(--hm-ink-muted)]">No events yet.</p>
          ) : (
            <ol className="space-y-3">
              {c.events.map((e) => (
                <li key={e.id} className="flex flex-wrap items-start justify-between gap-2 text-sm">
                  <div>
                    <p className="text-[var(--hm-ink-body)]">{e.summary}</p>
                    <p className="text-xs text-[var(--hm-ink-muted)]">
                      {formatDateTime(e.created_at)} · {formatStatus(e.event_type)}
                    </p>
                  </div>
                  <VisibilityBadge clientVisible={e.is_client_visible} />
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      {hasPermission("message:read") && (
        <Card className="border-[var(--hm-info-border)] bg-white">
          <CardHeader>
            <CardTitle as="h2" className="flex items-center gap-2 text-base">
              <MessageSquare className="h-4 w-4 text-[var(--hm-info-fg)]" aria-hidden="true" />
              Client messages
            </CardTitle>
            <p className="text-xs text-[var(--hm-info-fg)]">
              Visible to the client. Use internal notes for anything staff-only.
            </p>
          </CardHeader>
          <CardContent>
            <MessageThread
              caseId={c.id}
              viewer="STAFF"
              load={bffClient.getAdminCaseMessages}
              send={bffClient.sendAdminCaseMessage}
              markRead={bffClient.markAdminCaseMessagesRead}
              canSend={hasPermission("message:send")}
              composerHint="The client receives an email saying a message is waiting (the email does not include the message text)."
            />
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        {hasPermission("internal_note:read") && (
          <NotesPanel caseId={c.id} canWrite={hasPermission("internal_note:manage")} onError={fail} />
        )}
        {hasPermission("task:read") && (
          <TasksPanel caseId={c.id} staff={staff} canWrite={hasPermission("task:manage")} onError={fail} />
        )}
      </div>

      {hasPermission("document:read") && (
        <CaseDocumentsPanel c={c} onNotice={setNotice} />
      )}
    </div>
  );
}

function StatusForm({
  c,
  onDone,
  onError,
}: {
  c: BffCaseInternalDetail;
  onDone: (m: string) => Promise<void>;
  onError: (m: string) => void;
}) {
  const ids = useId();
  const { hasPermission } = useAuth();
  const canPublish = hasPermission("case:publish_client_status");
  const [internal, setInternal] = useState(c.internal_status);
  const [client, setClient] = useState(c.client_visible_status);
  const [summary, setSummary] = useState("");
  const [shareWithClient, setShareWithClient] = useState(false);
  const [saving, setSaving] = useState(false);
  const changed = internal !== c.internal_status || client !== c.client_visible_status;
  const valid = changed && summary.trim().length >= 3;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setSaving(true);
    const res = await bffClient.updateCaseStatus(c.id, {
      internal_status: internal !== c.internal_status ? internal : null,
      client_visible_status: client !== c.client_visible_status ? client : null,
      summary: summary.trim(),
      is_client_visible: shareWithClient,
    });
    setSaving(false);
    if (res.error) {
      onError(res.error.detail);
      return;
    }
    setSummary("");
    setShareWithClient(false);
    await onDone("Case status updated.");
  };

  return (
    <Card className="bg-white">
      <CardHeader>
        <CardTitle as="h2" className="text-base">Update status</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={`${ids}-internal`} className={labelClass}>
                Internal status
              </label>
              <select id={`${ids}-internal`} className={fieldClass} value={internal} onChange={(e) => setInternal(e.target.value)}>
                {CASE_INTERNAL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {formatStatus(s)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${ids}-client`} className={labelClass}>
                Status the client sees
              </label>
              <select
                id={`${ids}-client`}
                className={fieldClass}
                value={client}
                disabled={!canPublish}
                onChange={(e) => setClient(e.target.value)}
              >
                {CASE_CLIENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {formatStatus(s)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor={`${ids}-summary`} className={labelClass}>
              Summary of the change
            </label>
            <input
              id={`${ids}-summary`}
              className={fieldClass}
              maxLength={255}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
          </div>
          {canPublish && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={shareWithClient}
                onChange={(e) => setShareWithClient(e.target.checked)}
              />
              <span>
                Show this summary to the client in their portal.
                <span className="block text-xs text-[var(--hm-ink-muted)]">
                  Leave unticked to keep it as a staff-only timeline entry.
                </span>
              </span>
            </label>
          )}
          <div>
            <Button type="submit" size="sm" disabled={!valid || saving}>
              {saving ? "Saving…" : "Save status"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function AssignForm({
  c,
  consultants,
  onDone,
  onError,
}: {
  c: BffCaseInternalDetail;
  consultants: BffStaffMember[];
  onDone: (m: string) => Promise<void>;
  onError: (m: string) => void;
}) {
  const id = useId();
  const [consultant, setConsultant] = useState(c.assigned_consultant_id ?? "");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    const res = await bffClient.assignConsultant(c.id, consultant || null);
    setSaving(false);
    if (res.error) {
      onError(res.error.detail);
      return;
    }
    await onDone(consultant ? "Consultant assigned." : "Case unassigned.");
  };

  return (
    <Card className="bg-white">
      <CardHeader>
        <CardTitle as="h2" className="text-base">Assigned consultant</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div>
          <label htmlFor={id} className={labelClass}>
            Consultant
          </label>
          <select id={id} className={fieldClass} value={consultant} onChange={(e) => setConsultant(e.target.value)}>
            <option value="">Unassigned</option>
            {consultants.map((m) => (
              <option key={m.id} value={m.id}>
                {m.full_name}
              </option>
            ))}
          </select>
        </div>
        <Button
          size="sm"
          variant="secondary"
          disabled={saving || consultant === (c.assigned_consultant_id ?? "")}
          onClick={() => void submit()}
        >
          Save assignment
        </Button>
        <p className="text-xs text-[var(--hm-ink-muted)]">
          Consultants can only open cases assigned to them.
        </p>
      </CardContent>
    </Card>
  );
}

function NotesPanel({
  caseId,
  canWrite,
  onError,
}: {
  caseId: string;
  canWrite: boolean;
  onError: (m: string) => void;
}) {
  const { isAuthenticated } = useAuth();
  const id = useId();
  const notes = useBffQuery(() => bffClient.getCaseNotes(caseId), [caseId], isAuthenticated);
  const [body, setBody] = useState("");
  const [pinned, setPinned] = useState(false);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setSaving(true);
    const res = await bffClient.createCaseNote(caseId, { body: body.trim(), is_pinned: pinned });
    setSaving(false);
    if (res.error) {
      onError(res.error.detail);
      return;
    }
    setBody("");
    setPinned(false);
    await notes.reload();
  };

  const list = [...(notes.data ?? [])].sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned));

  return (
    <Card className="border-[var(--hm-warning-border)] bg-white">
      <CardHeader>
        <CardTitle as="h2" className="flex items-center gap-2 text-base">
          <Lock className="h-4 w-4 text-[var(--hm-warning-fg)]" aria-hidden="true" />
          Internal notes
        </CardTitle>
        <p className="text-xs text-[var(--hm-warning-fg)]">Staff only. Never shown to the client.</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {canWrite && (
          <form onSubmit={submit} className="space-y-2">
            <label htmlFor={id} className="sr-only">
              New internal note
            </label>
            <textarea
              id={id}
              rows={3}
              maxLength={5000}
              placeholder="Write an internal note…"
              className={fieldClass}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
                Pin to top
              </label>
              <Button type="submit" size="sm" disabled={saving || !body.trim()}>
                Add note
              </Button>
            </div>
          </form>
        )}
        {notes.isLoading ? (
          <LoadingState />
        ) : notes.error ? (
          <ErrorState error={notes.error} onRetry={notes.reload} />
        ) : list.length === 0 ? (
          <p className="text-sm text-[var(--hm-ink-muted)]">No internal notes yet.</p>
        ) : (
          <ul className="max-h-96 space-y-2 overflow-y-auto">
            {list.map((n) => (
              <li key={n.id} className="rounded-md border border-[var(--hm-warning-border)] bg-[var(--hm-warning-bg)] p-3 text-sm">
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--hm-warning-fg)]">
                  <span className="flex items-center gap-1 font-medium">
                    {n.is_pinned && <Pin className="h-3 w-3" aria-label="Pinned" />}
                    {n.author_name || "Staff"}
                  </span>
                  <span>{formatDateTime(n.created_at)}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-[var(--hm-warning-fg)]">{n.body}</p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function TasksPanel({
  caseId,
  staff,
  canWrite,
  onError,
}: {
  caseId: string;
  staff: BffStaffMember[];
  canWrite: boolean;
  onError: (m: string) => void;
}) {
  const { isAuthenticated } = useAuth();
  const ids = useId();
  const tasks = useBffQuery(() => bffClient.getCaseTasks(caseId), [caseId], isAuthenticated);
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("MEDIUM");
  const [assignee, setAssignee] = useState("");
  const [due, setDue] = useState("");
  const [saving, setSaving] = useState(false);
  const staffName = (id?: string | null) => staff.find((s) => s.id === id)?.full_name;

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) return;
    setSaving(true);
    const res = await bffClient.createCaseTask(caseId, {
      title: title.trim(),
      priority,
      assigned_to_user_id: assignee || null,
      due_at: due ? new Date(`${due}T17:00:00`).toISOString() : null,
    });
    setSaving(false);
    if (res.error) {
      onError(res.error.detail);
      return;
    }
    setTitle("");
    setDue("");
    await tasks.reload();
  };

  const [cancelling, setCancelling] = useState<BffTask | null>(null);
  const [busy, setBusy] = useState(false);

  const setStatus = async (task: BffTask, status: TaskStatus) => {
    // Cancelling takes a task off everyone's list: ask first (error prevention).
    if (status === "CANCELLED" && !cancelling) {
      setCancelling(task);
      return;
    }
    setBusy(true);
    const res = await bffClient.updateTask(task.id, { status });
    setBusy(false);
    setCancelling(null);
    if (res.error) {
      onError(res.error.detail);
      return;
    }
    await tasks.reload();
  };

  return (
    <Card className="bg-white">
      <CardHeader>
        <CardTitle as="h2" className="text-base">Tasks</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {canWrite && (
          <form onSubmit={create} className="grid gap-2 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor={`${ids}-title`} className={labelClass}>
                New task
              </label>
              <input id={`${ids}-title`} className={fieldClass} maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div>
              <label htmlFor={`${ids}-priority`} className={labelClass}>
                Priority
              </label>
              <select
                id={`${ids}-priority`}
                className={fieldClass}
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {formatStatus(p)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${ids}-assignee`} className={labelClass}>
                Assign to
              </label>
              <select id={`${ids}-assignee`} className={fieldClass} value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                <option value="">Unassigned</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${ids}-due`} className={labelClass}>
                Due date
              </label>
              <input id={`${ids}-due`} type="date" className={fieldClass} value={due} onChange={(e) => setDue(e.target.value)} />
            </div>
            <div className="flex items-end">
              <Button type="submit" size="sm" disabled={saving || title.trim().length < 2}>
                Add task
              </Button>
            </div>
          </form>
        )}
        {tasks.isLoading ? (
          <LoadingState />
        ) : tasks.error ? (
          <ErrorState error={tasks.error} onRetry={tasks.reload} />
        ) : (tasks.data ?? []).length === 0 ? (
          <p className="text-sm text-[var(--hm-ink-muted)]">No tasks yet.</p>
        ) : (
          <ul className="space-y-2">
            {(tasks.data ?? []).map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--hm-border-subtle)] p-3 text-sm">
                <div>
                  <p className={t.status === "DONE" ? "text-[var(--hm-ink-muted)] line-through" : "font-medium text-[var(--hm-primary)]"}>
                    {t.title}
                  </p>
                  <p className="text-xs text-[var(--hm-ink-muted)]">
                    {formatStatus(t.priority)} priority
                    {t.assigned_to_user_id ? ` · ${staffName(t.assigned_to_user_id) ?? "Assigned"}` : ""}
                    {t.due_at ? ` · due ${formatDate(t.due_at)}` : ""}
                  </p>
                </div>
                {canWrite ? (
                  <select
                    aria-label={`Status of task ${t.title}`}
                    className="rounded-md border border-[var(--hm-border-strong)] bg-white px-2 py-1 text-xs"
                    value={t.status}
                    onChange={(e) => void setStatus(t, e.target.value as TaskStatus)}
                  >
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {formatStatus(s)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <StatusBadge status={t.status} />
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <ConfirmDialog
        open={cancelling !== null}
        title="Cancel this task?"
        confirmLabel="Cancel task"
        cancelLabel="Keep task"
        tone="danger"
        busy={busy}
        onCancel={() => setCancelling(null)}
        onConfirm={() => cancelling && void setStatus(cancelling, "CANCELLED")}
      >
        <p>
          &ldquo;{cancelling?.title}&rdquo; will be marked cancelled. You can set it back to open later.
        </p>
      </ConfirmDialog>
    </Card>
  );
}

function CaseDocumentsPanel({
  c,
  onNotice,
}: {
  c: BffCaseInternalDetail;
  onNotice: (n: Notice) => void;
}) {
  const { isAuthenticated, hasPermission } = useAuth();
  const ids = useId();
  const documents = useBffQuery(() => bffClient.getAdminDocuments({ caseId: c.id }), [c.id], isAuthenticated);
  const requests = useBffQuery(() => bffClient.getAdminDocumentRequests({ caseId: c.id }), [c.id], isAuthenticated);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("IDENTITY");
  const [instructions, setInstructions] = useState("");
  const [due, setDue] = useState("");
  const [saving, setSaving] = useState(false);

  const reloadAll = async () => {
    await Promise.all([documents.reload(), requests.reload()]);
  };

  const createRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) return;
    setSaving(true);
    const res = await bffClient.createAdminDocumentRequest({
      applicant_id: c.applicant_id,
      case_id: c.id,
      category,
      title: title.trim(),
      instructions: instructions.trim() || null,
      due_at: due ? new Date(`${due}T17:00:00`).toISOString() : null,
    });
    setSaving(false);
    if (res.error) {
      onNotice({ tone: "error", message: res.error.detail });
      return;
    }
    setTitle("");
    setInstructions("");
    setDue("");
    onNotice({ tone: "success", message: "Document requested. The client has been notified by email." });
    await requests.reload();
  };

  return (
    <Card className="bg-white">
      <CardHeader>
        <CardTitle as="h2" className="text-base">Documents</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {hasPermission("document:request") && (
          <form onSubmit={createRequest} className="grid gap-3 rounded-lg border border-[var(--hm-border-subtle)] p-4 sm:grid-cols-2">
            <p className="text-sm font-semibold text-[var(--hm-primary)] sm:col-span-2">Request a document from the client</p>
            <div>
              <label htmlFor={`${ids}-title`} className={labelClass}>
                What do you need?
              </label>
              <input id={`${ids}-title`} className={fieldClass} maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div>
              <label htmlFor={`${ids}-category`} className={labelClass}>
                Category
              </label>
              <select id={`${ids}-category`} className={fieldClass} value={category} onChange={(e) => setCategory(e.target.value)}>
                {DOCUMENT_CATEGORIES.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor={`${ids}-instructions`} className={labelClass}>
                Instructions for the client (shown to them)
              </label>
              <textarea
                id={`${ids}-instructions`}
                rows={2}
                maxLength={2000}
                className={fieldClass}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor={`${ids}-due`} className={labelClass}>
                Due date (optional)
              </label>
              <input id={`${ids}-due`} type="date" className={fieldClass} value={due} onChange={(e) => setDue(e.target.value)} />
            </div>
            <div className="flex items-end">
              <Button type="submit" size="sm" disabled={saving || title.trim().length < 2}>
                Send request
              </Button>
            </div>
          </form>
        )}

        <div>
          <h3 className="text-sm font-semibold text-[var(--hm-primary)]">Requests</h3>
          {requests.isLoading ? (
            <LoadingState />
          ) : requests.error ? (
            <ErrorState error={requests.error} onRetry={requests.reload} />
          ) : (requests.data ?? []).length === 0 ? (
            <p className="mt-2 text-sm text-[var(--hm-ink-muted)]">No documents requested yet.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {(requests.data ?? []).map((r) => (
                <li key={r.id} className="rounded-md border border-[var(--hm-border-subtle)] p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-[var(--hm-primary)]">{r.title}</span>
                    <Badge variant={r.status === "RECEIVED" ? "gold" : "neutral"}>{formatStatus(r.status)}</Badge>
                  </div>
                  <p className="text-xs text-[var(--hm-ink-muted)]">
                    {categoryLabel(r.category)} · requested {formatDate(r.created_at)}
                  </p>
                  {r.status === "RECEIVED" && hasPermission("document:review") && (
                    <DocumentRequestReview
                      request={r}
                      onReviewed={async (message) => {
                        onNotice({ tone: "success", message });
                        await reloadAll();
                      }}
                      onError={(message) => onNotice({ tone: "error", message })}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h3 className="text-sm font-semibold text-[var(--hm-primary)]">Files</h3>
          {documents.isLoading ? (
            <LoadingState />
          ) : documents.error ? (
            <ErrorState error={documents.error} onRetry={documents.reload} />
          ) : (documents.data ?? []).length === 0 ? (
            <EmptyState title="No files uploaded for this case" />
          ) : (
            <ul className="mt-2 space-y-2">
              {(documents.data ?? []).map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--hm-border-subtle)] p-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[var(--hm-primary)]">{d.original_filename}</p>
                    <p className="text-xs text-[var(--hm-ink-muted)]">
                      {categoryLabel(d.document_category)} · {formatBytes(d.file_size)} · {formatDate(d.created_at)} · scan{" "}
                      {formatStatus(d.scan_status).toLowerCase()}
                    </p>
                  </div>
                  {d.document_status === "AVAILABLE" && hasPermission("document:download") ? (
                    <a
                      href={`/api/admin/documents/${encodeURIComponent(d.id)}/download`}
                      className={buttonVariants({ variant: "secondary", size: "sm" })}
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Download
                    </a>
                  ) : (
                    <Badge variant="placeholder">{formatStatus(d.document_status)}</Badge>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
