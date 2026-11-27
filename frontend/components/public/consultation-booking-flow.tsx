"use client";

import { useState } from "react";
import { Calendar, CheckCircle2, Clock, Lock, Mail, ShieldAlert, Video } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { BUSINESS_PLACEHOLDER } from "@/lib/mock-data/public-content";
import {
  BOOKING_DATES_MOCK,
  BOOKING_SLOTS_BY_DATE_MOCK,
  CONSULTATION_OPTIONS_MOCK,
} from "@/lib/mock-data/prototype-data";
import { formatDualTimezoneInstant } from "@/lib/utilities/timezone";
import { cn } from "@/lib/utilities/cn";

type MeetingFormat = "online_video" | "phone" | "in_person";

const BOOKING_STEPS = [
  "Choose Consultation",
  "Date & Dual-TZ Slot",
  "Your Details",
  "Confirm Preview",
];

export function ConsultationBookingFlow() {
  const [step, setStep] = useState(1);
  const [selectedTypeId, setSelectedTypeId] = useState(
    CONSULTATION_OPTIONS_MOCK[0].id
  );
  const [selectedDate, setSelectedDate] = useState<string>(
    BOOKING_DATES_MOCK[0].isoDate
  );
  const [selectedSlotId, setSelectedSlotId] = useState<string>(
    BOOKING_SLOTS_BY_DATE_MOCK[BOOKING_DATES_MOCK[0].isoDate][1].id
  );
  const [meetingFormat, setMeetingFormat] =
    useState<MeetingFormat>("online_video");
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [detailError, setDetailError] = useState<string | null>(null);
  const [confirmedRef, setConfirmedRef] = useState<string | null>(null);

  const selectedType =
    CONSULTATION_OPTIONS_MOCK.find((c) => c.id === selectedTypeId) ??
    CONSULTATION_OPTIONS_MOCK[0];
  const slotsForDate = BOOKING_SLOTS_BY_DATE_MOCK[selectedDate] ?? [];
  const selectedSlot =
    slotsForDate.find((s) => s.id === selectedSlotId) ?? slotsForDate[0];

  const selectedSlotFormatted = selectedSlot
    ? formatDualTimezoneInstant(new Date(selectedSlot.utcIso))
    : null;

  function handleStep3Continue() {
    if (!guestName.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail.trim())) {
      setDetailError("Please enter a fictional name and valid email format for preview.");
      return;
    }
    setDetailError(null);
    setStep(4);
  }

  return (
    <section className="py-10 sm:py-14">
      <Container className="max-w-5xl">
        <div className="mb-6">
          <div className="flex flex-wrap gap-2">
            <Badge variant="placeholder">ADR-004 OPEN · Provider-Independent Mockup</Badge>
            <Badge variant="gold">ADR-016 Enforced · No Public File Upload</Badge>
          </div>
          <h1 className="mt-3 font-editorial text-3xl font-semibold text-[var(--hm-navy)] sm:text-4xl">
            Schedule Your Migration Consultation
          </h1>
          <p className="mt-2 text-sm text-[var(--hm-ink-body)] sm:text-base">
            Timezone-aware scheduling connecting Pakistan (Asia/Karachi) and
            Australia (Australia/Melbourne). Mock availability only — no live
            calendar provider is connected while ADR-004 remains OPEN.
          </p>
        </div>

        {/* 4-Step Bar (ADR-016 compliant: NO public upload step) */}
        <ol
          aria-label="Booking steps"
          className="mb-8 grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {BOOKING_STEPS.map((label, idx) => {
            const num = idx + 1;
            const active = step === num && !confirmedRef;
            const done = step > num || Boolean(confirmedRef);
            return (
              <li
                key={label}
                className={cn(
                  "rounded-lg border px-3 py-2.5 text-xs",
                  active
                    ? "border-[var(--hm-navy)] bg-[var(--hm-navy)] text-white"
                    : done
                    ? "border-[var(--hm-gold-soft)] bg-[var(--hm-gold-tint)] text-[var(--hm-navy)]"
                    : "border-[var(--hm-border-subtle)] bg-white text-[var(--hm-ink-muted)]"
                )}
              >
                <span className="font-semibold">Step {num}: </span>
                <span>{label}</span>
              </li>
            );
          })}
        </ol>

        {confirmedRef ? (
          <Card className="border-[var(--hm-gold-soft)] bg-white">
            <CardContent className="p-6 sm:p-10">
              <div className="flex items-start gap-4">
                <CheckCircle2 className="mt-0.5 h-8 w-8 shrink-0 text-emerald-700" aria-hidden="true" />
                <div>
                  <Badge variant="gold">Booking Preview Only</Badge>
                  <h2 className="mt-2 font-editorial text-2xl font-semibold text-[var(--hm-navy)]">
                    Consultation Slot Preview Selected ({confirmedRef})
                  </h2>
                  <p className="mt-2 text-sm text-[var(--hm-ink-body)]">
                    No appointment was booked with an external provider (ADR-004
                    OPEN), and no personal data was stored. Per ADR-007, future
                    confirmations will be sent via{" "}
                    <strong>Amazon SES email only</strong> (WhatsApp excluded).
                  </p>
                  {selectedSlotFormatted && (
                    <div className="mt-4 rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-4 text-xs space-y-1">
                      <p>
                        <strong>Consultation Type:</strong> {selectedType.label} ({selectedType.durationMinutes} min)
                      </p>
                      <p>
                        <strong>Pakistan Time:</strong> {selectedSlotFormatted.karachiTime} ({selectedSlotFormatted.karachiZone})
                      </p>
                      <p>
                        <strong>Melbourne Time:</strong> {selectedSlotFormatted.melbourneTime} ({selectedSlotFormatted.melbourneZone}, {selectedSlotFormatted.dayShiftLabel})
                      </p>
                    </div>
                  )}
                  <div className="mt-6">
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setConfirmedRef(null);
                        setStep(1);
                      }}
                    >
                      Restart Booking Preview
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Main Interactive Panel */}
            <div className="lg:col-span-8">
              <Card className="bg-white">
                <CardHeader className="border-b border-[var(--hm-border-subtle)]">
                  <CardTitle className="text-xl">
                    Step {step} — {BOOKING_STEPS[step - 1]}
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-6 sm:p-8">
                  {step === 1 && (
                    <div className="space-y-4">
                      <div className="grid gap-3 sm:grid-cols-2">
                        {CONSULTATION_OPTIONS_MOCK.map((opt) => {
                          const selected = opt.id === selectedTypeId;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setSelectedTypeId(opt.id)}
                              aria-pressed={selected}
                              className={cn(
                                "rounded-lg border p-4 text-left transition-all",
                                selected
                                  ? "border-[var(--hm-navy)] bg-[var(--hm-gold-tint)]/60 ring-1 ring-[var(--hm-navy)]"
                                  : "border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)]"
                              )}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-semibold text-[var(--hm-navy)]">
                                  {opt.label}
                                </span>
                                <Badge variant="neutral">{opt.durationMinutes}m</Badge>
                              </div>
                              <p className="mt-1.5 text-xs text-[var(--hm-ink-muted)]">
                                {opt.summary}
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      <div className="pt-2">
                        <span className="block text-xs font-semibold text-[var(--hm-navy)]">
                          Meeting Format
                        </span>
                        <div className="mt-2 flex flex-wrap gap-3">
                          {[
                            { id: "online_video" as const, label: "Online Video" },
                            { id: "phone" as const, label: "Phone Call" },
                            { id: "in_person" as const, label: "Melbourne Office (Placeholder)" },
                          ].map((fmt) => (
                            <button
                              key={fmt.id}
                              type="button"
                              onClick={() => setMeetingFormat(fmt.id)}
                              aria-pressed={meetingFormat === fmt.id}
                              className={cn(
                                "rounded-md border px-3.5 py-2 text-xs font-medium",
                                meetingFormat === fmt.id
                                  ? "border-[var(--hm-navy)] bg-[var(--hm-navy)] text-white"
                                  : "border-[var(--hm-border-strong)] bg-white text-[var(--hm-navy)]"
                              )}
                            >
                              {fmt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex justify-end pt-4">
                        <Button variant="primary" onClick={() => setStep(2)}>
                          Continue to Date &amp; Time
                        </Button>
                      </div>
                    </div>
                  )}

                  {step === 2 && (
                    <div className="space-y-6">
                      {/* Date Picker Row */}
                      <div>
                        <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--hm-navy)]">
                          <Calendar className="h-4 w-4 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                          <span>Select Mock Date</span>
                        </p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {BOOKING_DATES_MOCK.map((d) => {
                            const selected = d.isoDate === selectedDate;
                            return (
                              <button
                                key={d.isoDate}
                                type="button"
                                onClick={() => {
                                  setSelectedDate(d.isoDate);
                                  const firstAvail =
                                    BOOKING_SLOTS_BY_DATE_MOCK[d.isoDate]?.find(
                                      (s) => s.available
                                    ) ?? BOOKING_SLOTS_BY_DATE_MOCK[d.isoDate]?.[0];
                                  if (firstAvail) setSelectedSlotId(firstAvail.id);
                                }}
                                aria-pressed={selected}
                                className={cn(
                                  "rounded-lg border px-3 py-2.5 text-xs font-medium",
                                  selected
                                    ? "border-[var(--hm-navy)] bg-[var(--hm-navy)] text-white"
                                    : "border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] text-[var(--hm-navy)]"
                                )}
                              >
                                {d.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Dual-Timezone Slot Grid */}
                      <div>
                        <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--hm-navy)]">
                          <Clock className="h-4 w-4 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                          <span>
                            Select Available Slot (IANA Asia/Karachi &amp; Australia/Melbourne)
                          </span>
                        </p>
                        <div className="grid gap-3 sm:grid-cols-3">
                          {slotsForDate.map((slot) => {
                            const tz = formatDualTimezoneInstant(
                              new Date(slot.utcIso)
                            );
                            const selected = slot.id === selectedSlotId;
                            return (
                              <button
                                key={slot.id}
                                type="button"
                                disabled={!slot.available}
                                onClick={() => setSelectedSlotId(slot.id)}
                                aria-pressed={selected}
                                className={cn(
                                  "rounded-lg border p-3 text-left transition-all",
                                  !slot.available &&
                                    "cursor-not-allowed bg-slate-100 opacity-50",
                                  selected
                                    ? "border-[var(--hm-navy)] bg-[var(--hm-navy)] text-white"
                                    : "border-[var(--hm-border-strong)] bg-white text-[var(--hm-navy)] hover:bg-[var(--hm-bg-subtle)]"
                                )}
                              >
                                <div className="text-xs font-semibold">
                                  {tz.karachiTime} {tz.karachiZone}
                                </div>
                                <div
                                  className={cn(
                                    "mt-1 text-[11px]",
                                    selected ? "text-[var(--hm-gold-soft)]" : "text-[var(--hm-ink-muted)]"
                                  )}
                                >
                                  {tz.melbourneTime} {tz.melbourneZone} ({tz.dayShiftLabel})
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex justify-between pt-4">
                        <Button variant="secondary" onClick={() => setStep(1)}>
                          Back
                        </Button>
                        <Button variant="primary" onClick={() => setStep(3)}>
                          Continue to Details
                        </Button>
                      </div>
                    </div>
                  )}

                  {step === 3 && (
                    <div className="space-y-5">
                      <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-950">
                        <div className="flex items-start gap-2">
                          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                          <p>
                            <strong>ADR-016 Security Enforcement:</strong> Public
                            document uploads are removed from booking. After a
                            future confirmed booking, supporting documents are
                            uploaded strictly inside the authenticated Applicant
                            Portal.
                          </p>
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="bookingGuestName"
                            className="block text-xs font-semibold text-[var(--hm-navy)]"
                          >
                            Full Name (Fictional Preview) *
                          </label>
                          <input
                            id="bookingGuestName"
                            type="text"
                            value={guestName}
                            onChange={(e) => setGuestName(e.target.value)}
                            placeholder="e.g., Usman Tariq"
                            className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] px-3 py-2 text-sm text-[var(--hm-navy)]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="bookingGuestEmail"
                            className="block text-xs font-semibold text-[var(--hm-navy)]"
                          >
                            Email Address *
                          </label>
                          <input
                            id="bookingGuestEmail"
                            type="email"
                            value={guestEmail}
                            onChange={(e) => setGuestEmail(e.target.value)}
                            placeholder="demo@example.invalid"
                            className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] px-3 py-2 text-sm text-[var(--hm-navy)]"
                          />
                        </div>
                      </div>

                      {detailError && (
                        <p role="alert" className="text-xs font-medium text-red-700">
                          {detailError}
                        </p>
                      )}

                      <div className="flex justify-between pt-4">
                        <Button variant="secondary" onClick={() => setStep(2)}>
                          Back
                        </Button>
                        <Button variant="primary" onClick={handleStep3Continue}>
                          Review Summary
                        </Button>
                      </div>
                    </div>
                  )}

                  {step === 4 && (
                    <div className="space-y-5">
                      <div className="rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-4 text-sm text-[var(--hm-ink-body)] space-y-2">
                        <p>
                          <strong>Consultation:</strong> {selectedType.label} ({selectedType.durationMinutes} min)
                        </p>
                        <p>
                          <strong>Format:</strong>{" "}
                          {meetingFormat.replace("_", " ")}
                        </p>
                        {selectedSlotFormatted && (
                          <p>
                            <strong>Time:</strong> {selectedSlotFormatted.karachiTime} PKT /{" "}
                            {selectedSlotFormatted.melbourneTime} {selectedSlotFormatted.melbourneZone} (
                            {selectedSlotFormatted.dayShiftLabel})
                          </p>
                        )}
                        <p>
                          <strong>Contact:</strong> {guestName} ({guestEmail})
                        </p>
                      </div>

                      <div className="flex items-start gap-2 rounded-lg border border-[var(--hm-gold-soft)] bg-[var(--hm-gold-tint)]/50 p-3.5 text-xs text-[var(--hm-navy)]">
                        <Mail className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          Planned notification channel: Email-only via Amazon SES
                          (`ap-southeast-2`, ADR-007). Payment is deferred from
                          Release 1 (ADR-006).
                        </span>
                      </div>

                      <div className="flex justify-between pt-4">
                        <Button variant="secondary" onClick={() => setStep(3)}>
                          Back
                        </Button>
                        <Button
                          variant="gold"
                          onClick={() => setConfirmedRef("MOCK-BOOK-2026-019")}
                        >
                          Confirm Preview Slot
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Right Summary & Consultant Placeholder */}
            <div className="space-y-4 lg:col-span-4">
              <Card className="bg-white">
                <CardHeader>
                  <Badge variant="placeholder" className="w-fit">
                    Unverified Placeholder
                  </Badge>
                  <CardTitle className="mt-2 text-lg">
                    {BUSINESS_PLACEHOLDER.leadConsultantName}
                  </CardTitle>
                  <p className="text-xs text-[var(--hm-ink-muted)]">
                    {BUSINESS_PLACEHOLDER.marnDisplay}
                  </p>
                </CardHeader>
                <CardContent className="space-y-3 text-xs text-[var(--hm-ink-body)]">
                  <div className="flex items-center gap-2">
                    <Video className="h-4 w-4 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                    <span>{selectedType.label}</span>
                  </div>
                  {selectedSlotFormatted && (
                    <div className="rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-3">
                      <div className="font-semibold text-[var(--hm-navy)]">
                        {selectedSlotFormatted.karachiTime} {selectedSlotFormatted.karachiZone}
                      </div>
                      <div className="mt-0.5 text-[var(--hm-ink-muted)]">
                        {selectedSlotFormatted.melbourneTime}{" "}
                        {selectedSlotFormatted.melbourneZone} (
                        {selectedSlotFormatted.dayShiftLabel})
                      </div>
                    </div>
                  )}
                  <div className="flex items-start gap-2 pt-2 text-[11px] text-[var(--hm-ink-muted)]">
                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                    <span>
                      Provider-independent UI preview. No real slot lock or
                      booking API is connected.
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </Container>
    </section>
  );
}
