"use client";

import { useId, useState } from "react";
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
import { upcomingAppointments, type PortalData } from "@/components/portal/portal-data";
import { PortalBooking } from "@/components/portal/portal-booking";
import { bffClient, type BffAppointment, type BffTimeSlot } from "@/lib/bff-client";
import { useMountTime } from "@/lib/hooks/use-now";
import type { BookingPreselection } from "@/lib/utilities/booking-handoff";
import { browserTimeZone, formatDateTime, formatStatus } from "@/lib/utilities/format";

const MEETING_MODE_LABELS: Record<string, string> = {
  ONLINE_VIDEO: "Online video",
  PHONE: "Phone",
  IN_PERSON_MELBOURNE: "In person (Melbourne office)",
};

/** Mirrors the backend rule: applicants cannot self-serve changes within 24 hours of the start. */
const SELF_SERVICE_CUTOFF_MS = 24 * 60 * 60 * 1000;

type Mode = { kind: "cancel" | "reschedule"; appointmentId: string } | null;

/** Opens the booking form, optionally with a time chosen on the public booking page. */
export interface BookingRequest {
  preselection: Partial<BookingPreselection> | null;
}

export function PortalAppointments({
  data,
  initialBooking = null,
}: {
  data: PortalData;
  initialBooking?: BookingRequest | null;
}) {
  const { appointments } = data;
  const [notice, setNotice] = useState<Notice | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [booking, setBooking] = useState<BookingRequest | null>(initialBooking);

  const openBooking = () => {
    setNotice(null);
    setMode(null);
    setBooking({ preselection: null });
  };

  const booked = async (message: string) => {
    setBooking(null);
    setNotice({ tone: "success", message });
    await appointments.reload();
  };

  const all = appointments.data ?? [];
  const upcoming = upcomingAppointments(all);
  const upcomingIds = new Set(upcoming.map((a) => a.id));
  const past = all.filter((a) => !upcomingIds.has(a.id));

  const done = async (message: string) => {
    setNotice({ tone: "success", message });
    setMode(null);
    await appointments.reload();
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Appointments"
        description="Times are shown in your appointment's timezone. Changes are possible up to 24 hours before the start."
        actions={
          booking ? null : (
            <Button size="sm" onClick={openBooking}>
              Book a consultation
            </Button>
          )
        }
      />
      <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

      {booking && (
        <PortalBooking
          data={data}
          preselection={booking.preselection}
          onBooked={booked}
          onClose={() => setBooking(null)}
        />
      )}

      {appointments.isLoading ? (
        <LoadingState />
      ) : appointments.error ? (
        <ErrorState error={appointments.error} onRetry={appointments.reload} />
      ) : all.length === 0 ? (
        booking ? null : (
          <EmptyState title="No appointments yet">
            <button type="button" className="font-medium underline" onClick={openBooking}>
              Book your first consultation
            </button>
          </EmptyState>
        )
      ) : (
        <>
          <Card className="bg-white">
            <CardHeader>
              <CardTitle as="h2" className="text-base">Upcoming</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {upcoming.length === 0 ? (
                <p className="text-sm text-[var(--hm-ink-muted)]">No upcoming appointments.</p>
              ) : (
                upcoming.map((appt) => (
                  <AppointmentItem
                    key={appt.id}
                    appt={appt}
                    mode={mode?.appointmentId === appt.id ? mode.kind : null}
                    onMode={(kind) => setMode(kind ? { kind, appointmentId: appt.id } : null)}
                    onDone={done}
                    onError={(message) => setNotice({ tone: "error", message })}
                  />
                ))
              )}
            </CardContent>
          </Card>
          {past.length > 0 && (
            <Card className="bg-white">
              <CardHeader>
                <CardTitle as="h2" className="text-base">Past and cancelled</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {past.map((appt) => (
                  <div key={appt.id} className="flex flex-wrap justify-between gap-2 text-sm">
                    <span>
                      {appt.consultation_type_name || "Consultation"} ·{" "}
                      {formatDateTime(appt.effective_starts_at || appt.starts_at, appt.applicant_timezone)}
                    </span>
                    <Badge>{formatStatus(appt.status)}</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function AppointmentItem({
  appt,
  mode,
  onMode,
  onDone,
  onError,
}: {
  appt: BffAppointment;
  mode: "cancel" | "reschedule" | null;
  onMode: (kind: "cancel" | "reschedule" | null) => void;
  onDone: (message: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const now = useMountTime();
  const start = appt.effective_starts_at || appt.starts_at;
  const canChange = new Date(start).getTime() - now > SELF_SERVICE_CUTOFF_MS;

  return (
    <div className="rounded-lg border border-[var(--hm-border-subtle)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-[var(--hm-primary)]">
            {appt.consultation_type_name || "Consultation"}
          </p>
          <p className="text-sm text-[var(--hm-ink-body)]">{formatDateTime(start, appt.applicant_timezone)}</p>
          <p className="text-xs text-[var(--hm-ink-muted)]">
            {MEETING_MODE_LABELS[appt.meeting_mode] ?? formatStatus(appt.meeting_mode)}
            {appt.consultant_name ? ` · with ${appt.consultant_name}` : ""}
          </p>
          {appt.meeting_details?.office_location && (
            <p className="text-xs text-[var(--hm-ink-muted)]">{appt.meeting_details.office_location}</p>
          )}
        </div>
        <Badge variant={appt.status === "CONFIRMED" ? "success" : "neutral"}>{formatStatus(appt.status)}</Badge>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {appt.meeting_details?.join_url && (
          <a
            href={appt.meeting_details.join_url}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ size: "sm" })}
          >
            Join meeting
          </a>
        )}
        {canChange && mode === null && (
          <>
            <Button size="sm" variant="secondary" onClick={() => onMode("reschedule")}>
              Reschedule
            </Button>
            <Button size="sm" variant="secondary" className="text-[var(--hm-danger-fg)]" onClick={() => onMode("cancel")}>
              Cancel
            </Button>
          </>
        )}
        {!canChange && (
          <span className="text-xs text-[var(--hm-ink-muted)]">
            Within 24 hours of the start, please call us to make changes.
          </span>
        )}
      </div>

      {mode === "cancel" && (
        <CancelForm appt={appt} onClose={() => onMode(null)} onDone={onDone} onError={onError} />
      )}
      {mode === "reschedule" && (
        <RescheduleForm appt={appt} onClose={() => onMode(null)} onDone={onDone} onError={onError} />
      )}
    </div>
  );
}

function CancelForm({
  appt,
  onClose,
  onDone,
  onError,
}: {
  appt: BffAppointment;
  onClose: () => void;
  onDone: (message: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const id = useId();
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return;
    setSubmitting(true);
    const res = await bffClient.cancelApplicantAppointment(appt.id, { reason: reason.trim() });
    setSubmitting(false);
    if (res.error) {
      onError(res.error.detail || "The appointment could not be cancelled.");
      return;
    }
    await onDone("Your appointment has been cancelled.");
  };

  return (
    <form onSubmit={submit} className="mt-4 space-y-3 border-t border-[var(--hm-border-subtle)] pt-4">
      <div>
        <label htmlFor={id} className={labelClass}>
          Reason for cancelling
        </label>
        <textarea
          id={id}
          required
          maxLength={500}
          rows={2}
          className={fieldClass}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="danger" disabled={submitting || !reason.trim()}>
          {submitting ? "Cancelling…" : "Confirm cancellation"}
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={onClose}>
          Keep appointment
        </Button>
      </div>
    </form>
  );
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function RescheduleForm({
  appt,
  onClose,
  onDone,
  onError,
}: {
  appt: BffAppointment;
  onClose: () => void;
  onDone: (message: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const [slots, setSlots] = useState<BffTimeSlot[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const timezone = appt.applicant_timezone || browserTimeZone();

  const loadSlots = async () => {
    setLoading(true);
    const start = new Date(Date.now() + SELF_SERVICE_CUTOFF_MS);
    const end = new Date(start.getTime() + 21 * 24 * 60 * 60 * 1000);
    const res = await bffClient.getPublicBookingSlots({
      consultationTypeId: appt.consultation_type_id,
      startDate: isoDate(start),
      endDate: isoDate(end),
      timezone,
    });
    setLoading(false);
    if (res.error) {
      onError(res.error.detail || "Available times could not be loaded.");
      return;
    }
    setSlots(res.data?.slots ?? []);
  };

  const submit = async () => {
    if (!selected) return;
    setSubmitting(true);
    const res = await bffClient.rescheduleApplicantAppointment(appt.id, {
      new_starts_at: selected,
      applicant_timezone: timezone,
      reason: "Rescheduled by applicant in portal",
    });
    setSubmitting(false);
    if (res.error) {
      onError(res.error.detail || "The appointment could not be rescheduled.");
      return;
    }
    await onDone(`Rescheduled to ${formatDateTime(selected, timezone)}.`);
  };

  return (
    <div className="mt-4 space-y-3 border-t border-[var(--hm-border-subtle)] pt-4">
      {slots === null ? (
        <Button size="sm" onClick={() => void loadSlots()} disabled={loading}>
          {loading ? "Finding times…" : "Show available times"}
        </Button>
      ) : slots.length === 0 ? (
        <p className="text-sm text-[var(--hm-ink-muted)]">
          No times are available in the next three weeks. Please contact us.
        </p>
      ) : (
        <fieldset>
          <legend className={labelClass}>Choose a new time ({timezone})</legend>
          <div className="mt-2 grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">
            {slots.map((slot) => (
              <label
                key={`${slot.consultant_user_id}-${slot.starts_at}`}
                className="flex cursor-pointer items-center gap-2 rounded-md border border-[var(--hm-border-subtle)] p-2 text-sm has-[:checked]:border-[var(--hm-primary)] has-[:checked]:bg-[var(--hm-bg-subtle)]"
              >
                <input
                  type="radio"
                  name={`slot-${appt.id}`}
                  value={slot.starts_at}
                  checked={selected === slot.starts_at}
                  onChange={() => setSelected(slot.starts_at)}
                />
                {formatDateTime(slot.starts_at, timezone)}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="flex gap-2">
        {slots && slots.length > 0 && (
          <Button size="sm" onClick={() => void submit()} disabled={!selected || submitting}>
            {submitting ? "Rescheduling…" : "Confirm new time"}
          </Button>
        )}
        <Button size="sm" variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  );
}
