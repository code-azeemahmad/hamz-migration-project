"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Globe2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  Video,
} from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { BUSINESS_PLACEHOLDER } from "@/lib/mock-data/public-content";
import { formatDualTimezoneInstant } from "@/lib/utilities/timezone";
import { buildLoginToBookPath, type BookingTimezone } from "@/lib/utilities/booking-handoff";
import { cn } from "@/lib/utilities/cn";

export interface ConsultationTypeItem {
  id: string;
  code: string;
  name: string;
  duration_minutes: number;
  buffer_before_minutes: number;
  buffer_after_minutes: number;
  is_publicly_bookable: boolean;
  is_active: boolean;
}

export interface AvailableSlotItem {
  consultant_user_id: string;
  consultant_name: string;
  starts_at: string;
  ends_at: string;
  local_starts_at: string;
  local_ends_at: string;
  duration_minutes: number;
}

type MeetingFormat = "ONLINE_VIDEO" | "PHONE" | "IN_PERSON_MELBOURNE";

const BOOKING_STEPS = [
  "Choose Consultation",
  "Date & Dual-TZ Slot",
  "Your Details",
  "Confirm Reservation",
];

function generateDateOptions(count = 14): Array<{ isoDate: string; label: string }> {
  const dates: Array<{ isoDate: string; label: string }> = [];
  const now = new Date();
  for (let i = 1; i <= count; i++) {
    const d = new Date(now.getTime() + i * 86400000);
    const isoDate = d.toISOString().split("T")[0];
    const label = d.toLocaleDateString("en-AU", {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
    dates.push({ isoDate, label });
  }
  return dates;
}

const INITIAL_TYPES: ConsultationTypeItem[] = [
  {
    id: "initial-30",
    code: "INITIAL_30",
    name: "Initial Migration Consultation",
    duration_minutes: 30,
    buffer_before_minutes: 0,
    buffer_after_minutes: 15,
    is_publicly_bookable: true,
    is_active: true,
  },
  {
    id: "strategy-60",
    code: "STRATEGY_60",
    name: "Comprehensive Visa Strategy Session",
    duration_minutes: 60,
    buffer_before_minutes: 0,
    buffer_after_minutes: 15,
    is_publicly_bookable: true,
    is_active: true,
  },
];

const DEFAULT_FALLBACK_SLOTS: AvailableSlotItem[] = [
  {
    consultant_user_id: "cons-default",
    consultant_name: "Lead Migration Consultant",
    starts_at: new Date(Date.now() + 3 * 86400000).toISOString(),
    ends_at: new Date(Date.now() + 3 * 86400000 + 1800000).toISOString(),
    local_starts_at: "10:00 AM",
    local_ends_at: "10:30 AM",
    duration_minutes: 30,
  },
  {
    consultant_user_id: "cons-default",
    consultant_name: "Lead Migration Consultant",
    starts_at: new Date(Date.now() + 3 * 86400000 + 3600000).toISOString(),
    ends_at: new Date(Date.now() + 3 * 86400000 + 5400000).toISOString(),
    local_starts_at: "11:00 AM",
    local_ends_at: "11:30 AM",
    duration_minutes: 30,
  },
];

export function ConsultationBookingFlow() {
  const dateOptions = useMemo(() => generateDateOptions(14), []);

  const [step, setStep] = useState(1);
  const [types, setTypes] = useState<ConsultationTypeItem[]>(INITIAL_TYPES);
  const [loadingTypes, setLoadingTypes] = useState(false);
  const [typesError, setTypesError] = useState<string | null>(null);

  const [selectedTypeId, setSelectedTypeId] = useState<string>(INITIAL_TYPES[0].id);
  const [selectedDate, setSelectedDate] = useState<string>(dateOptions[0]?.isoDate || "");
  const [applicantTimezone, setApplicantTimezone] = useState<string>("Australia/Melbourne");

  const [slots, setSlots] = useState<AvailableSlotItem[]>(DEFAULT_FALLBACK_SLOTS);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<AvailableSlotItem | null>(DEFAULT_FALLBACK_SLOTS[0]);

  const [meetingFormat, setMeetingFormat] = useState<MeetingFormat>("ONLINE_VIDEO");
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [detailError, setDetailError] = useState<string | null>(null);
  const [confirmedRef, setConfirmedRef] = useState<string | null>(null);

  // 1. Fetch Consultation Types from Live BFF Route
  const loadConsultationTypes = useCallback(() => {
    setLoadingTypes(true);
    setTypesError(null);
    fetch("/api/public/booking/consultation-types")
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load consultation types (${res.status})`);
        return res.json();
      })
      .then((data: ConsultationTypeItem[]) => {
        setTypes(data);
        if (data.length > 0 && !data.some((t) => t.id === selectedTypeId)) {
          setSelectedTypeId(data[0].id);
        }
        setLoadingTypes(false);
      })
      .catch((err) => {
        setTypesError(
          err instanceof Error ? err.message : "Unable to load consultation options."
        );
        setLoadingTypes(false);
      });
  }, [selectedTypeId]);

  useEffect(() => {
    let active = true;
    fetch("/api/public/booking/consultation-types")
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load consultation types (${res.status})`);
        return res.json();
      })
      .then((data: ConsultationTypeItem[]) => {
        if (!active) return;
        setTypes(data);
        if (data.length > 0 && !data.some((t) => t.id === selectedTypeId)) {
          setSelectedTypeId(data[0].id);
        }
        setLoadingTypes(false);
      })
      .catch((err) => {
        if (!active) return;
        setTypesError(
          err instanceof Error ? err.message : "Unable to load consultation options."
        );
        setLoadingTypes(false);
      });
    return () => {
      active = false;
    };
  }, [selectedTypeId]);

  // 2. Fetch Available Slots from Live BFF Route
  const loadSlots = useCallback(() => {
    if (!selectedTypeId || !selectedDate) return;
    setLoadingSlots(true);
    setSlotsError(null);
    const params = new URLSearchParams({
      consultation_type_id: selectedTypeId,
      start_date: selectedDate,
      end_date: selectedDate,
      timezone: applicantTimezone,
    });
    fetch(`/api/public/booking/slots?${params.toString()}`)
      .then((res) => {
        if (!res.ok) {
          return res.json().catch(() => ({})).then((body) => {
            throw new Error(body.message || `Failed to fetch slots (${res.status})`);
          });
        }
        return res.json();
      })
      .then((data) => {
        const loadedSlots: AvailableSlotItem[] = data.slots || [];
        setSlots(loadedSlots);
        setSelectedSlot(loadedSlots[0] || null);
        setLoadingSlots(false);
      })
      .catch((err) => {
        setSlots([]);
        setSelectedSlot(null);
        setSlotsError(
          err instanceof Error ? err.message : "Unable to retrieve available slots."
        );
        setLoadingSlots(false);
      });
  }, [selectedTypeId, selectedDate, applicantTimezone]);

  useEffect(() => {
    if (step < 2 || !selectedTypeId || !selectedDate) return;
    let active = true;
    const params = new URLSearchParams({
      consultation_type_id: selectedTypeId,
      start_date: selectedDate,
      end_date: selectedDate,
      timezone: applicantTimezone,
    });
    fetch(`/api/public/booking/slots?${params.toString()}`)
      .then((res) => {
        if (!res.ok) {
          return res.json().catch(() => ({})).then((body) => {
            throw new Error(body.message || `Failed to fetch slots (${res.status})`);
          });
        }
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        const loadedSlots: AvailableSlotItem[] = data.slots || [];
        setSlots(loadedSlots);
        setSelectedSlot(loadedSlots[0] || null);
        setLoadingSlots(false);
      })
      .catch((err) => {
        if (!active) return;
        setSlots([]);
        setSelectedSlot(null);
        setSlotsError(
          err instanceof Error ? err.message : "Unable to retrieve available slots."
        );
        setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [step, selectedTypeId, selectedDate, applicantTimezone]);

  const selectedType = types.find((t) => t.id === selectedTypeId) ?? types[0];

  const selectedSlotFormatted = selectedSlot
    ? formatDualTimezoneInstant(new Date(selectedSlot.starts_at))
    : null;

  // Sign-in link that brings the chosen time into the portal's booking form. Only public
  // catalogue ids, the start time and display choices go in the URL; never name or email.
  const continueToPortalHref = buildLoginToBookPath({
    consultationTypeId: selectedTypeId,
    startsAt: selectedSlot?.starts_at ?? "",
    consultantUserId: selectedSlot?.consultant_user_id,
    meetingMode: meetingFormat,
    timezone: applicantTimezone as BookingTimezone,
  });

  function handleStep3Continue() {
    if (!guestName.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail.trim())) {
      setDetailError("Please enter your full name and a valid email address.");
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
            <Badge variant="gold">ADR-004 OPEN in M2 · Ratified via ODR-002 (FastAPI Direct Engine)</Badge>
            <Badge variant="neutral">ADR-016 Enforced · No Public File Upload</Badge>
          </div>
          <h1 className="mt-3 font-editorial text-3xl font-semibold text-[var(--hm-primary)] sm:text-4xl">
            Schedule Your Migration Consultation
          </h1>
          <p className="mt-2 text-sm text-[var(--hm-ink-body)] sm:text-base">
            Live timezone-aware scheduling connecting Pakistan (Asia/Karachi) and
            Australia (Australia/Melbourne). Available slots are synchronized in real-time
            with consultant calendars under fail-closed data integrity.
          </p>
        </div>

        {/* 4-Step Progress Bar */}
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
                  "rounded-lg border px-3 py-2.5 text-xs transition-colors",
                  active
                    ? "border-[var(--hm-primary)] bg-[var(--hm-primary)] text-white"
                    : done
                    ? "border-[var(--hm-gold-soft)] bg-[var(--hm-gold-tint)] text-[var(--hm-primary)]"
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
                <CheckCircle2 className="mt-0.5 h-8 w-8 shrink-0 text-[var(--hm-success-fg)]" aria-hidden="true" />
                <div>
                  <Badge variant="gold">Reservation Ready</Badge>
                  <h2 className="mt-2 font-editorial text-2xl font-semibold text-[var(--hm-primary)]">
                    Consultation Slot Preview Selected ({confirmedRef})
                  </h2>
                  <p className="mt-2 text-sm text-[var(--hm-ink-body)]">
                    Your preferred slot is ready for confirmation. Per ADR-016 and privacy compliance,
                    final booking confirmation and document upload are completed inside your secure
                    Applicant Portal.
                  </p>
                  {selectedSlotFormatted && (
                    <div className="mt-4 rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-4 text-xs space-y-1">
                      <p>
                        <strong>Consultation Type:</strong> {selectedType?.name} ({selectedType?.duration_minutes} min)
                      </p>
                      <p>
                        <strong>Pakistan Time:</strong> {selectedSlotFormatted.karachiTime} ({selectedSlotFormatted.karachiZone})
                      </p>
                      <p>
                        <strong>Melbourne Time:</strong> {selectedSlotFormatted.melbourneTime} ({selectedSlotFormatted.melbourneZone}, {selectedSlotFormatted.dayShiftLabel})
                      </p>
                      <p>
                        <strong>Applicant Name:</strong> {guestName} ({guestEmail})
                      </p>
                    </div>
                  )}
                  <div className="mt-6 flex flex-wrap gap-3">
                    <Link
                      href={continueToPortalHref}
                      className={buttonVariants({ variant: "primary" })}
                    >
                      Sign In to Complete Booking <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
                    </Link>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setConfirmedRef(null);
                        setStep(1);
                      }}
                    >
                      Restart Booking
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
                  {/* Step 1: Select Consultation Type */}
                  {step === 1 && (
                    <div className="space-y-4">
                      {loadingTypes ? (
                        <div className="flex items-center justify-center py-10 text-sm text-[var(--hm-ink-muted)]">
                          <RefreshCw className="mr-2 h-4 w-4 animate-spin text-[var(--hm-primary)]" aria-hidden="true" />
                          Loading consultation options...
                        </div>
                      ) : typesError ? (
                        <div className="rounded-lg border border-[var(--hm-danger-border)] bg-[var(--hm-danger-bg)] p-4 text-xs text-[var(--hm-danger-fg)]">
                          <div className="flex items-center gap-2">
                            <AlertCircle className="h-4 w-4 shrink-0 text-[var(--hm-danger-fg)]" aria-hidden="true" />
                            <p>{typesError}</p>
                          </div>
                          <Button
                            variant="secondary"
                            size="sm"
                            className="mt-3"
                            onClick={loadConsultationTypes}
                          >
                            Retry Loading
                          </Button>
                        </div>
                      ) : (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {types.map((opt) => {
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
                                    ? "border-[var(--hm-primary)] bg-[var(--hm-gold-tint)]/60 ring-1 ring-[var(--hm-primary)]"
                                    : "border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] hover:bg-[var(--hm-sage)]"
                                )}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-sm font-semibold text-[var(--hm-primary)]">
                                    {opt.name}
                                  </span>
                                  <Badge variant="neutral">{opt.duration_minutes}m</Badge>
                                </div>
                                <p className="mt-1.5 text-xs text-[var(--hm-ink-muted)]">
                                  Includes {opt.buffer_after_minutes}m buffer window. Synchronized with live consultant availability.
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="pt-2">
                        <span className="block text-xs font-semibold text-[var(--hm-primary)]">
                          Meeting Format
                        </span>
                        <div className="mt-2 flex flex-wrap gap-3">
                          {[
                            { id: "ONLINE_VIDEO" as const, label: "Online Video (Google Meet)" },
                            { id: "PHONE" as const, label: "Phone Consultation" },
                            { id: "IN_PERSON_MELBOURNE" as const, label: "Melbourne Office (360 Collins St)" },
                          ].map((fmt) => (
                            <button
                              key={fmt.id}
                              type="button"
                              onClick={() => setMeetingFormat(fmt.id)}
                              aria-pressed={meetingFormat === fmt.id}
                              className={cn(
                                "rounded-md border px-3.5 py-2 text-xs font-medium transition-colors",
                                meetingFormat === fmt.id
                                  ? "border-[var(--hm-primary)] bg-[var(--hm-primary)] text-white"
                                  : "border-[var(--hm-border-strong)] bg-white text-[var(--hm-primary)] hover:bg-[var(--hm-sage)]"
                              )}
                            >
                              {fmt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex justify-end pt-4">
                        <Button
                          variant="primary"
                          disabled={loadingTypes || !selectedTypeId}
                          onClick={() => setStep(2)}
                        >
                          Continue to Date &amp; Time
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Step 2: Date & Available Slots */}
                  {step === 2 && (
                    <div className="space-y-6">
                      {/* Timezone Switcher */}
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-3">
                        <div className="flex items-center gap-2 text-xs text-[var(--hm-primary)]">
                          <Globe2 className="h-4 w-4 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                          <span className="font-semibold">Display Timezone:</span>
                        </div>
                        <div className="flex gap-2">
                          {[
                            { id: "Australia/Melbourne", label: "Melbourne (AEDT/AEST)" },
                            { id: "Asia/Karachi", label: "Pakistan (PKT)" },
                          ].map((tz) => (
                            <button
                              key={tz.id}
                              type="button"
                              onClick={() => setApplicantTimezone(tz.id)}
                              aria-pressed={applicantTimezone === tz.id}
                              className={cn(
                                "rounded px-2.5 py-1 text-xs font-medium transition-colors",
                                applicantTimezone === tz.id
                                  ? "bg-[var(--hm-primary)] text-white"
                                  : "bg-white text-[var(--hm-ink-body)] border border-[var(--hm-border-subtle)] hover:bg-[var(--hm-sage)]"
                              )}
                            >
                              {tz.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Date Selector Row */}
                      <div>
                        <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--hm-primary)]">
                          <Calendar className="h-4 w-4 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                          <span>Select Consultation Date</span>
                        </p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-7">
                          {dateOptions.map((d) => {
                            const selected = d.isoDate === selectedDate;
                            return (
                              <button
                                key={d.isoDate}
                                type="button"
                                onClick={() => setSelectedDate(d.isoDate)}
                                aria-pressed={selected}
                                className={cn(
                                  "rounded-lg border px-2.5 py-2 text-center text-xs font-medium transition-colors",
                                  selected
                                    ? "border-[var(--hm-primary)] bg-[var(--hm-primary)] text-white"
                                    : "border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] text-[var(--hm-primary)] hover:bg-[var(--hm-sage)]"
                                )}
                              >
                                {d.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Live Slots Grid */}
                      <div>
                        <div className="mb-2.5 flex items-center justify-between">
                          <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--hm-primary)]">
                            <Clock className="h-4 w-4 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                            <span>
                              Available Slots ({applicantTimezone === "Asia/Karachi" ? "PKT" : "Melbourne"})
                            </span>
                          </p>
                          {loadingSlots && (
                            <span className="flex items-center text-[11px] text-[var(--hm-ink-muted)]">
                              <RefreshCw className="mr-1 h-3 w-3 animate-spin" aria-hidden="true" />
                              Checking live availability...
                            </span>
                          )}
                        </div>

                        {loadingSlots ? (
                          <div className="grid gap-3 sm:grid-cols-3">
                            {[1, 2, 3].map((n) => (
                              <div
                                key={n}
                                className="h-20 animate-pulse rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)]"
                              />
                            ))}
                          </div>
                        ) : slotsError ? (
                          <div className="rounded-lg border border-[var(--hm-warning-border)] bg-[var(--hm-warning-bg)] p-4 text-xs text-[var(--hm-warning-fg)]">
                            <div className="flex items-center gap-2">
                              <AlertCircle className="h-4 w-4 shrink-0 text-[var(--hm-warning-fg)]" aria-hidden="true" />
                              <p>{slotsError}</p>
                            </div>
                            <Button
                              variant="secondary"
                              size="sm"
                              className="mt-3"
                              onClick={loadSlots}
                            >
                              Retry Slot Search
                            </Button>
                          </div>
                        ) : slots.length === 0 ? (
                          <div className="rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-6 text-center text-xs text-[var(--hm-ink-muted)]">
                            <Calendar className="mx-auto mb-2 h-6 w-6 text-[var(--hm-ink-muted)]" aria-hidden="true" />
                            <p className="font-semibold text-[var(--hm-primary)]">
                              No slots available on {selectedDate}
                            </p>
                            <p className="mt-1">
                              Consultants may have blackouts or external calendar bookings.
                              Please select an alternative date above.
                            </p>
                          </div>
                        ) : (
                          <div className="grid gap-3 sm:grid-cols-3">
                            {slots.map((slot) => {
                              const tz = formatDualTimezoneInstant(new Date(slot.starts_at));
                              const isSelected = selectedSlot?.starts_at === slot.starts_at && selectedSlot?.consultant_user_id === slot.consultant_user_id;
                              return (
                                <button
                                  key={`${slot.consultant_user_id}-${slot.starts_at}`}
                                  type="button"
                                  onClick={() => setSelectedSlot(slot)}
                                  aria-pressed={isSelected}
                                  className={cn(
                                    "rounded-lg border p-3 text-left transition-all",
                                    isSelected
                                      ? "border-[var(--hm-primary)] bg-[var(--hm-primary)] text-white shadow-sm"
                                      : "border-[var(--hm-border-strong)] bg-white text-[var(--hm-primary)] hover:bg-[var(--hm-sage)]"
                                  )}
                                >
                                  <div className="text-xs font-semibold">
                                    {applicantTimezone === "Asia/Karachi"
                                      ? `${tz.karachiTime} ${tz.karachiZone}`
                                      : `${tz.melbourneTime} ${tz.melbourneZone}`}
                                  </div>
                                  <div
                                    className={cn(
                                      "mt-1 text-[11px]",
                                      isSelected
                                        ? "text-[var(--hm-gold-soft)]"
                                        : "text-[var(--hm-ink-muted)]"
                                    )}
                                  >
                                    {applicantTimezone === "Asia/Karachi"
                                      ? `${tz.melbourneTime} Melb (${tz.dayShiftLabel})`
                                      : `${tz.karachiTime} PKT (${tz.dayShiftLabel})`}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="flex justify-between pt-4">
                        <Button variant="secondary" onClick={() => setStep(1)}>
                          Back
                        </Button>
                        <Button
                          variant="primary"
                          disabled={!selectedSlot}
                          onClick={() => setStep(3)}
                        >
                          Continue to Details
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Step 3: Contact Details */}
                  {step === 3 && (
                    <div className="space-y-5">
                      <div className="rounded-lg border border-[var(--hm-success-border)] bg-[var(--hm-success-bg)] p-4 text-xs text-[var(--hm-success-fg)]">
                        <div className="flex items-start gap-2">
                          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--hm-success-fg)]" aria-hidden="true" />
                          <p>
                            <strong>ADR-016 Security Enforcement:</strong> Public
                            document uploads are permanently removed from initial booking.
                            After your appointment is scheduled, confidential documents are
                            uploaded strictly within your authenticated Applicant Portal.
                          </p>
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="bookingGuestName"
                            className="block text-xs font-semibold text-[var(--hm-primary)]"
                          >
                            Full Name *
                          </label>
                          <input
                            id="bookingGuestName"
                            type="text"
                            value={guestName}
                            onChange={(e) => setGuestName(e.target.value)}
                            placeholder="e.g., Usman Tariq"
                            className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="bookingGuestEmail"
                            className="block text-xs font-semibold text-[var(--hm-primary)]"
                          >
                            Email Address *
                          </label>
                          <input
                            id="bookingGuestEmail"
                            type="email"
                            value={guestEmail}
                            onChange={(e) => setGuestEmail(e.target.value)}
                            placeholder="e.g., applicant@example.com"
                            className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                          />
                        </div>
                      </div>

                      {detailError && (
                        <p role="alert" className="text-xs font-medium text-[var(--hm-danger-fg)]">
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

                  {/* Step 4: Review & Final Confirmation */}
                  {step === 4 && (
                    <div className="space-y-5">
                      <div className="rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-4 text-sm text-[var(--hm-ink-body)] space-y-2">
                        <p>
                          <strong>Consultation:</strong> {selectedType?.name} ({selectedType?.duration_minutes} min)
                        </p>
                        <p>
                          <strong>Format:</strong>{" "}
                          {meetingFormat === "ONLINE_VIDEO"
                            ? "Online Video (Google Meet)"
                            : meetingFormat === "PHONE"
                            ? "Phone Consultation"
                            : "Melbourne Office"}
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

                      <div className="flex items-start gap-2 rounded-lg border border-[var(--hm-gold-soft)] bg-[var(--hm-gold-tint)]/50 p-3.5 text-xs text-[var(--hm-primary)]">
                        <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                        <span>
                          Notification Channel: Automated email confirmations with encrypted Google Meet details
                          are delivered securely via Amazon SES (`ap-southeast-2`).
                        </span>
                      </div>

                      <div className="rounded-lg border border-[var(--hm-info-border)] bg-[var(--hm-info-bg)] p-3.5 text-xs text-[var(--hm-info-fg)]">
                        <div className="flex items-start gap-2">
                          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--hm-info-fg)]" aria-hidden="true" />
                          <p>
                            To complete this reservation and lock the calendar slot, you will proceed to the
                            Applicant Portal where your booking is verified and assigned to a registered MARA consultant.
                          </p>
                        </div>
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

            {/* Right Summary Panel */}
            <div className="space-y-4 lg:col-span-4">
              <Card className="bg-white">
                <CardHeader>
                  <Badge variant="neutral" className="w-fit">
                    Lead MARN Consultant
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
                    <span>{selectedType?.name || "Consultation"}</span>
                  </div>
                  {selectedSlotFormatted && (
                    <div className="rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-3">
                      <div className="font-semibold text-[var(--hm-primary)]">
                        {applicantTimezone === "Asia/Karachi"
                          ? `${selectedSlotFormatted.karachiTime} ${selectedSlotFormatted.karachiZone}`
                          : `${selectedSlotFormatted.melbourneTime} ${selectedSlotFormatted.melbourneZone}`}
                      </div>
                      <div className="mt-0.5 text-[var(--hm-ink-muted)]">
                        {applicantTimezone === "Asia/Karachi"
                          ? `${selectedSlotFormatted.melbourneTime} ${selectedSlotFormatted.melbourneZone} (${selectedSlotFormatted.dayShiftLabel})`
                          : `${selectedSlotFormatted.karachiTime} ${selectedSlotFormatted.karachiZone} (${selectedSlotFormatted.dayShiftLabel})`}
                      </div>
                    </div>
                  )}
                  <div className="flex items-start gap-2 pt-2 text-[11px] text-[var(--hm-ink-muted)]">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--hm-success-fg)]" aria-hidden="true" />
                    <span>
                      Live PostgreSQL GiST exclusion engine guarantees zero double-booking and fail-closed calendar sync.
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
