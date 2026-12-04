"use client";

import { useId, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState, LoadingState, fieldClass, labelClass } from "@/components/workspace/workspace-ui";
import type { PortalData } from "@/components/portal/portal-data";
import { bffClient, type BffTimeSlot } from "@/lib/bff-client";
import { useBffQuery } from "@/lib/hooks/use-bff-query";
import {
  BOOKING_TIMEZONES,
  MEETING_MODES,
  sameInstant,
  type BookingPreselection,
  type BookingTimezone,
  type MeetingMode,
} from "@/lib/utilities/booking-handoff";
import { browserTimeZone, formatDateTime } from "@/lib/utilities/format";

export const MEETING_MODE_LABELS: Record<MeetingMode, string> = {
  ONLINE_VIDEO: "Online video",
  PHONE: "Phone",
  IN_PERSON_MELBOURNE: "In person (Melbourne office)",
};

const TIMEZONE_LABELS: Record<BookingTimezone, string> = {
  "Asia/Karachi": "Pakistan time (PKT)",
  "Australia/Melbourne": "Melbourne time",
};

/** How far ahead the portal offers times. The backend caps a search at 60 days. */
const SEARCH_DAYS = 21;

/** Errors meaning "this time can no longer be booked": refresh the list and pick again. */
const SLOT_GONE_CODES = new Set([
  "BOOKING_CONFLICT",
  "CONSULTANT_NOT_AVAILABLE",
  "MINIMUM_NOTICE_REQUIRED",
  "CALENDAR_SYNC_STALE",
  "NO_CONSULTANTS_AVAILABLE",
  "CONSULTANT_NOT_FOUND",
]);

function slotKey(slot: Pick<BffTimeSlot, "consultant_user_id" | "starts_at">): string {
  return `${slot.consultant_user_id}|${slot.starts_at}`;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Calendar day of an instant in a timezone, as YYYY-MM-DD (en-CA formats that way). */
function dayKey(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

function dayLabel(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-AU", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(iso));
}

function timeLabel(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-AU", { timeZone, hour: "numeric", minute: "2-digit" }).format(
    new Date(iso)
  );
}

/** A fresh request key. Kept in React state only (never in browser storage). */
function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `portal-${crypto.randomUUID()}`;
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return `portal-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function defaultTimezone(): BookingTimezone {
  const tz = browserTimeZone();
  return (BOOKING_TIMEZONES as readonly string[]).includes(tz) ? (tz as BookingTimezone) : "Asia/Karachi";
}

export function PortalBooking({
  data,
  preselection,
  onBooked,
  onClose,
}: {
  data: PortalData;
  preselection?: Partial<BookingPreselection> | null;
  onBooked: (message: string) => Promise<void> | void;
  onClose: () => void;
}) {
  const ids = useId();
  const types = useBffQuery(() => bffClient.getPublicConsultationTypes(), []);
  const bookableTypes = useMemo(
    () => (types.data ?? []).filter((t) => t.is_active && t.is_publicly_bookable),
    [types.data]
  );

  const [chosenTypeId, setChosenTypeId] = useState<string | null>(preselection?.consultationTypeId ?? null);
  const [timezone, setTimezone] = useState<BookingTimezone>(preselection?.timezone ?? defaultTimezone);
  const [mode, setMode] = useState<MeetingMode>(preselection?.meetingMode ?? "ONLINE_VIDEO");
  const [caseId, setCaseId] = useState("");
  const [notes, setNotes] = useState("");
  const [chosenDay, setChosenDay] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey] = useState(newIdempotencyKey);
  const [pendingPreselection, setPendingPreselection] = useState(
    preselection?.startsAt ? preselection : null
  );

  // A preselected type that is not (or no longer) offered falls back to the first bookable type.
  const typeId =
    chosenTypeId && bookableTypes.some((t) => t.id === chosenTypeId)
      ? chosenTypeId
      : (bookableTypes[0]?.id ?? null);
  const selectedType = bookableTypes.find((t) => t.id === typeId) ?? null;

  const slotsQuery = useBffQuery(
    () => {
      const start = new Date();
      const end = new Date(start.getTime() + SEARCH_DAYS * 24 * 60 * 60 * 1000);
      return bffClient.getPublicBookingSlots({
        consultationTypeId: typeId as string,
        startDate: isoDate(start),
        endDate: isoDate(end),
        timezone,
      });
    },
    [typeId, timezone],
    typeId !== null
  );
  const slots = useMemo(() => slotsQuery.data?.slots ?? [], [slotsQuery.data]);

  const days = useMemo(() => {
    const seen = new Map<string, string>();
    for (const slot of slots) {
      const key = dayKey(slot.starts_at, timezone);
      if (!seen.has(key)) seen.set(key, dayLabel(slot.starts_at, timezone));
    }
    return Array.from(seen, ([key, label]) => ({ key, label }));
  }, [slots, timezone]);

  const selectedSlot = slots.find((s) => slotKey(s) === selectedKey) ?? null;
  const day =
    chosenDay && days.some((d) => d.key === chosenDay) ? chosenDay : (days[0]?.key ?? null);
  const daySlots = slots.filter((s) => dayKey(s.starts_at, timezone) === day);

  // Once the slots for the preselected type are in, keep the visitor's chosen time if it is
  // still offered; otherwise say so plainly and let them pick again. Resolved once, during
  // render (React's "adjust state when inputs change" pattern), so no effect is needed.
  if (pendingPreselection && !slotsQuery.isLoading && slotsQuery.data) {
    setPendingPreselection(null);
    const match =
      typeId === pendingPreselection.consultationTypeId
        ? slotsQuery.data.slots.find(
            (s) =>
              sameInstant(s.starts_at, pendingPreselection.startsAt as string) &&
              (!pendingPreselection.consultantUserId ||
                s.consultant_user_id === pendingPreselection.consultantUserId)
          )
        : undefined;
    if (match) {
      setSelectedKey(slotKey(match));
      setChosenDay(dayKey(match.starts_at, timezone));
      setMessage({ tone: "info", text: "We kept the time you chose on our website. Check the details and confirm." });
    } else {
      setMessage({
        tone: "error",
        text: "The time you chose on our website is no longer available. Please choose another time.",
      });
    }
  }

  const cases = data.cases.data ?? [];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlot || !typeId || submitting) return;
    setSubmitting(true);
    setMessage(null);
    const res = await bffClient.bookAppointment({
      consultation_type_id: typeId,
      consultant_user_id: selectedSlot.consultant_user_id,
      starts_at: selectedSlot.starts_at,
      applicant_timezone: timezone,
      meeting_mode: mode,
      case_id: caseId || null,
      notes: notes.trim() || null,
      idempotency_key: idempotencyKey,
    });
    setSubmitting(false);
    if (res.error) {
      if (res.error.error && SLOT_GONE_CODES.has(res.error.error)) {
        setSelectedKey(null);
        setMessage({
          tone: "error",
          text: "Sorry, that time has just been taken or is too soon to book. Please choose another time.",
        });
        await slotsQuery.reload();
        return;
      }
      setMessage({ tone: "error", text: res.error.detail || "Your consultation could not be booked." });
      return;
    }
    await onBooked(
      `Booked: ${selectedType?.name ?? "Consultation"} on ${formatDateTime(selectedSlot.starts_at, timezone)}.`
    );
  };

  return (
    <Card className="bg-white" aria-labelledby={`${ids}-title`}>
      <CardHeader>
        <CardTitle as="h2" id={`${ids}-title`} className="text-base">
          Book a consultation
        </CardTitle>
      </CardHeader>
      <CardContent>
        {types.isLoading ? (
          <LoadingState label="Loading consultation types…" />
        ) : types.error ? (
          <ErrorState error={types.error} onRetry={types.reload} />
        ) : bookableTypes.length === 0 ? (
          <p className="text-sm text-[var(--hm-ink-muted)]">Online booking is not available right now. Please contact us.</p>
        ) : (
          <form onSubmit={submit} className="space-y-5">
            {message && (
              <p
                role={message.tone === "error" ? "alert" : "status"}
                className={
                  message.tone === "error"
                    ? "rounded-md border border-[var(--hm-warning-border)] bg-[var(--hm-warning-bg)] p-3 text-sm text-[var(--hm-warning-fg)]"
                    : "rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-3 text-sm text-[var(--hm-primary)]"
                }
              >
                {message.text}
              </p>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor={`${ids}-type`} className={labelClass}>
                  Consultation
                </label>
                <select
                  id={`${ids}-type`}
                  className={fieldClass}
                  value={typeId ?? ""}
                  onChange={(e) => {
                    setChosenTypeId(e.target.value);
                    setSelectedKey(null);
                  }}
                >
                  {bookableTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.duration_minutes} min)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`${ids}-tz`} className={labelClass}>
                  Show times in
                </label>
                <select
                  id={`${ids}-tz`}
                  className={fieldClass}
                  value={timezone}
                  onChange={(e) => {
                    setTimezone(e.target.value as BookingTimezone);
                    setChosenDay(null);
                  }}
                >
                  {BOOKING_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {TIMEZONE_LABELS[tz]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <fieldset>
              <legend className={labelClass}>How would you like to meet?</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {MEETING_MODES.map((m) => (
                  <label
                    key={m}
                    className="flex cursor-pointer items-center gap-2 rounded-md border border-[var(--hm-border-subtle)] px-3 py-2 text-sm has-[:checked]:border-[var(--hm-primary)] has-[:checked]:bg-[var(--hm-bg-subtle)]"
                  >
                    <input
                      type="radio"
                      name={`${ids}-mode`}
                      value={m}
                      checked={mode === m}
                      onChange={() => setMode(m)}
                    />
                    {MEETING_MODE_LABELS[m]}
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              {slotsQuery.isLoading ? (
                <LoadingState label="Finding available times…" />
              ) : slotsQuery.error ? (
                <ErrorState error={slotsQuery.error} onRetry={slotsQuery.reload} />
              ) : slots.length === 0 ? (
                <p className="text-sm text-[var(--hm-ink-muted)]">
                  No times are available in the next three weeks. Please contact us.
                </p>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label htmlFor={`${ids}-day`} className={labelClass}>
                      Day
                    </label>
                    <select
                      id={`${ids}-day`}
                      className={fieldClass}
                      value={day ?? ""}
                      onChange={(e) => setChosenDay(e.target.value)}
                    >
                      {days.map((d) => (
                        <option key={d.key} value={d.key}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <fieldset>
                    <legend className={labelClass}>Time ({TIMEZONE_LABELS[timezone]})</legend>
                    <div className="mt-2 grid max-h-72 gap-2 overflow-y-auto sm:grid-cols-2">
                      {daySlots.map((slot) => (
                        <label
                          key={slotKey(slot)}
                          className="flex cursor-pointer items-center gap-2 rounded-md border border-[var(--hm-border-subtle)] p-2 text-sm has-[:checked]:border-[var(--hm-primary)] has-[:checked]:bg-[var(--hm-bg-subtle)]"
                        >
                          <input
                            type="radio"
                            name={`${ids}-slot`}
                            value={slotKey(slot)}
                            checked={selectedKey === slotKey(slot)}
                            onChange={() => setSelectedKey(slotKey(slot))}
                          />
                          <span>
                            {timeLabel(slot.starts_at, timezone)}
                            {slot.consultant_name ? (
                              <span className="text-[var(--hm-ink-muted)]"> · {slot.consultant_name}</span>
                            ) : null}
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </div>
              )}
            </div>

            {cases.length > 0 && (
              <div>
                <label htmlFor={`${ids}-case`} className={labelClass}>
                  Related case (optional)
                </label>
                <select
                  id={`${ids}-case`}
                  className={fieldClass}
                  value={caseId}
                  onChange={(e) => setCaseId(e.target.value)}
                >
                  <option value="">Not about a specific case</option>
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.case_reference} · {c.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor={`${ids}-notes`} className={labelClass}>
                Anything we should know before the meeting? (optional)
              </label>
              <textarea
                id={`${ids}-notes`}
                rows={3}
                maxLength={1000}
                className={fieldClass}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {selectedSlot && (
              <p className="text-sm text-[var(--hm-ink-body)]">
                You are booking <strong>{selectedType?.name}</strong> on{" "}
                <strong>{formatDateTime(selectedSlot.starts_at, timezone)}</strong> ({MEETING_MODE_LABELS[mode]}).
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={!selectedSlot || submitting}>
                {submitting ? "Booking…" : "Confirm booking"}
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={onClose}>
                Close
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
