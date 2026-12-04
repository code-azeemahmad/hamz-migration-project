"use client";

import { useId, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { bffClient, type BffEnquiry, type BffStaffMember } from "@/lib/bff-client";
import { useBffQuery } from "@/lib/hooks/use-bff-query";
import { formatDateTime, formatStatus } from "@/lib/utilities/format";
import { ENQUIRY_SETTABLE_STATUSES, ENQUIRY_STATUSES } from "@/lib/utilities/staff-options";

const CLOSED_STATUSES = new Set(["CONVERTED_TO_APPLICANT", "CLOSED", "SPAM"]);

export function AdminEnquiries({
  consultants,
  onOpenCase,
}: {
  consultants: BffStaffMember[];
  onOpenCase: (caseId: string) => void;
}) {
  const { isAuthenticated } = useAuth();
  const ids = useId();
  const [status, setStatus] = useState<string>("NEW");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const enquiries = useBffQuery(
    () => bffClient.getAdminEnquiries({ status: status || undefined, search: search || undefined, limit: 100 }),
    [status, search],
    isAuthenticated
  );

  const onChanged = async (message: string) => {
    setNotice({ tone: "success", message });
    await enquiries.reload();
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Enquiries"
        description="Review incoming enquiries, update their progress and open a case when someone becomes a client."
      />
      <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(searchInput.trim());
        }}
      >
        <div>
          <label htmlFor={`${ids}-status`} className={labelClass}>
            Status
          </label>
          <select id={`${ids}-status`} className={fieldClass} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {ENQUIRY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {formatStatus(s)}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-56 flex-1">
          <label htmlFor={`${ids}-search`} className={labelClass}>
            Search name or email
          </label>
          <input
            id={`${ids}-search`}
            type="search"
            className={fieldClass}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <Button type="submit" size="sm" variant="secondary">
          Search
        </Button>
      </form>

      {enquiries.isLoading ? (
        <LoadingState />
      ) : enquiries.error ? (
        <ErrorState error={enquiries.error} onRetry={enquiries.reload} />
      ) : (enquiries.data ?? []).length === 0 ? (
        <EmptyState title="No enquiries match these filters" />
      ) : (
        <div className="space-y-3">
          {(enquiries.data ?? []).map((enq) => (
            <Card key={enq.id} className="bg-white">
              <CardContent className="p-4">
                <button
                  type="button"
                  className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
                  aria-expanded={expanded === enq.id}
                  onClick={() => setExpanded(expanded === enq.id ? null : enq.id)}
                >
                  <span>
                    <span className="block text-sm font-semibold text-[var(--hm-primary)]">{enq.full_name}</span>
                    <span className="block text-xs text-[var(--hm-ink-muted)]">
                      {enq.enquiry_type === "SMART_ASSESSMENT" ? "Smart Assessment · " : ""}
                      {formatStatus(enq.category)} · received {formatDateTime(enq.created_at)}
                    </span>
                  </span>
                  <Badge variant={enq.status === "NEW" ? "gold" : "neutral"}>{formatStatus(enq.status)}</Badge>
                </button>
                {expanded === enq.id && (
                  <EnquiryDetail
                    enquiry={enq}
                    consultants={consultants}
                    onChanged={onChanged}
                    onError={(message) => setNotice({ tone: "error", message })}
                    onOpenCase={onOpenCase}
                  />
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function EnquiryDetail({
  enquiry,
  consultants,
  onChanged,
  onError,
  onOpenCase,
}: {
  enquiry: BffEnquiry;
  consultants: BffStaffMember[];
  onChanged: (message: string) => Promise<void>;
  onError: (message: string) => void;
  onOpenCase: (caseId: string) => void;
}) {
  const { hasPermission } = useAuth();
  const ids = useId();
  const [newStatus, setNewStatus] = useState(enquiry.status);
  const [saving, setSaving] = useState(false);
  const [showConvert, setShowConvert] = useState(false);
  const canManage = hasPermission("enquiry:manage");
  const canConvert = hasPermission("enquiry:convert") && !CLOSED_STATUSES.has(enquiry.status);

  const saveStatus = async () => {
    setSaving(true);
    const res = await bffClient.updateEnquiryStatus(enquiry.id, { status: newStatus });
    setSaving(false);
    if (res.error) {
      onError(res.error.detail);
      return;
    }
    await onChanged(`Enquiry from ${enquiry.full_name} marked ${formatStatus(newStatus).toLowerCase()}.`);
  };

  return (
    <div className="mt-4 space-y-4 border-t border-[var(--hm-border-subtle)] pt-4 text-sm">
      <dl className="grid gap-3 sm:grid-cols-3">
        <div>
          <dt className="text-xs text-[var(--hm-ink-muted)]">Email</dt>
          <dd className="break-all">{enquiry.email_normalized}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--hm-ink-muted)]">Phone</dt>
          <dd>{enquiry.phone || "—"}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--hm-ink-muted)]">Prefers</dt>
          <dd>{formatStatus(enquiry.preferred_contact_method)}</dd>
        </div>
      </dl>
      {enquiry.message && (
        <p className="whitespace-pre-wrap rounded-md bg-[var(--hm-bg-subtle)] p-3 text-[var(--hm-ink-body)]">
          {enquiry.message}
        </p>
      )}
      {enquiry.enquiry_type === "SMART_ASSESSMENT" && <AssessmentAnswers enquiryId={enquiry.id} />}

      <div className="flex flex-wrap items-end gap-3">
        {canManage && enquiry.status !== "CONVERTED_TO_APPLICANT" && (
          <>
            <div>
              <label htmlFor={`${ids}-status`} className={labelClass}>
                Update status
              </label>
              <select
                id={`${ids}-status`}
                className={fieldClass}
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value)}
              >
                {ENQUIRY_SETTABLE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {formatStatus(s)}
                  </option>
                ))}
              </select>
            </div>
            <Button size="sm" variant="secondary" disabled={saving || newStatus === enquiry.status} onClick={() => void saveStatus()}>
              Save status
            </Button>
          </>
        )}
        {canConvert && !showConvert && (
          <Button size="sm" onClick={() => setShowConvert(true)}>
            Open a case
          </Button>
        )}
      </div>

      {showConvert && (
        <ConvertForm
          enquiry={enquiry}
          consultants={consultants}
          onCancel={() => setShowConvert(false)}
          onError={onError}
          onConverted={async (caseId, reference) => {
            await onChanged(`Case ${reference} opened for ${enquiry.full_name}.`);
            onOpenCase(caseId);
          }}
        />
      )}
    </div>
  );
}

function ConvertForm({
  enquiry,
  consultants,
  onCancel,
  onError,
  onConverted,
}: {
  enquiry: BffEnquiry;
  consultants: BffStaffMember[];
  onCancel: () => void;
  onError: (message: string) => void;
  onConverted: (caseId: string, reference: string) => Promise<void>;
}) {
  const ids = useId();
  const [subclass, setSubclass] = useState("");
  const [title, setTitle] = useState("");
  const [consultant, setConsultant] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const valid = subclass.trim().length >= 2 && title.trim().length >= 3;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setSubmitting(true);
    const res = await bffClient.convertEnquiryToCase(enquiry.id, {
      visa_subclass_code: subclass.trim(),
      title: title.trim(),
      assigned_consultant_id: consultant || null,
      initial_notes: notes.trim() || null,
    });
    setSubmitting(false);
    if (res.error || !res.data) {
      onError(res.error?.detail || "The case could not be opened.");
      return;
    }
    await onConverted(res.data.id, res.data.case_reference);
  };

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-lg border border-[var(--hm-border-subtle)] p-4 sm:grid-cols-2">
      <div>
        <label htmlFor={`${ids}-subclass`} className={labelClass}>
          Visa subclass (e.g. 189, 500)
        </label>
        <input id={`${ids}-subclass`} className={fieldClass} maxLength={32} value={subclass} onChange={(e) => setSubclass(e.target.value)} />
      </div>
      <div>
        <label htmlFor={`${ids}-title`} className={labelClass}>
          Case title
        </label>
        <input id={`${ids}-title`} className={fieldClass} maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div>
        <label htmlFor={`${ids}-consultant`} className={labelClass}>
          Assign consultant
        </label>
        <select id={`${ids}-consultant`} className={fieldClass} value={consultant} onChange={(e) => setConsultant(e.target.value)}>
          <option value="">Unassigned</option>
          {consultants.map((c) => (
            <option key={c.id} value={c.id}>
              {c.full_name}
            </option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${ids}-notes`} className={labelClass}>
          Internal note (staff only, never shown to the client)
        </label>
        <textarea id={`${ids}-notes`} rows={2} maxLength={2000} className={fieldClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" size="sm" disabled={!valid || submitting}>
          {submitting ? "Opening…" : "Open case"}
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

const ANSWER_LABELS: Record<string, string> = {
  occupation_field: "Occupation / field",
  experience_years: "Work experience",
  english_level: "English level",
  study_goal_level: "Intended study level",
  has_offer_letter: "Offer letter",
  relationship_type: "Family pathway",
  decision_timeline: "Decision received",
  additional_notes: "Additional notes",
};

const FREE_TEXT_ANSWERS = new Set(["occupation_field", "additional_notes"]);

function AssessmentAnswers({ enquiryId }: { enquiryId: string }) {
  const assessment = useBffQuery(() => bffClient.getAdminEnquiryAssessment(enquiryId), [enquiryId]);
  if (assessment.isLoading) return <LoadingState />;
  if (assessment.error || !assessment.data) {
    return <p className="text-xs text-[var(--hm-ink-muted)]">Assessment answers are unavailable.</p>;
  }
  const a = assessment.data;
  return (
    <section aria-label="Smart Assessment answers" className="rounded-md border border-[var(--hm-border-subtle)] p-3">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--hm-ink-muted)]">
        Smart Assessment answers (for human review — not an eligibility outcome)
      </h4>
      <dl className="mt-2 grid gap-2 sm:grid-cols-2">
        <div>
          <dt className="text-xs text-[var(--hm-ink-muted)]">Area of interest</dt>
          <dd>{formatStatus(a.area_of_interest)}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--hm-ink-muted)]">Location</dt>
          <dd>{formatStatus(a.location_status)}</dd>
        </div>
        {Object.entries(a.answers_json).map(([key, value]) => (
          <div key={key} className={key === "additional_notes" ? "sm:col-span-2" : undefined}>
            <dt className="text-xs text-[var(--hm-ink-muted)]">{ANSWER_LABELS[key] ?? formatStatus(key)}</dt>
            <dd className="whitespace-pre-wrap">{FREE_TEXT_ANSWERS.has(key) ? value : formatStatus(value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
