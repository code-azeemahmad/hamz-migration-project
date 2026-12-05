"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CalendarX, Check, LoaderCircle, Moon, Sparkles, Sunrise } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ChoiceCard, ChoiceGroup } from "@/components/ui/choice";
import { Container } from "@/components/ui/container";
import { BUSINESS_PLACEHOLDER } from "@/lib/mock-data/public-content";
import {
  buildLoginToBookPath,
  type BookingTimezone,
  type MeetingMode,
} from "@/lib/utilities/booking-handoff";
import {
  MELBOURNE_TZ,
  clockLabel,
  dayKey,
  dayLabel,
  defaultBookingTimezone,
  describeSlot,
  detectedFromDevice,
  firstAvailable,
  groupByPartOfDay,
  otherSide,
  placeName,
  shortDayLabel,
  suitsBoth,
  summariseDays,
  upcomingDayKeys,
  type OtherSide,
} from "@/lib/utilities/booking-times";
import { cn } from "@/lib/utilities/cn";
import { browserTimeZone } from "@/lib/utilities/format";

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

/*
 * Public booking page. Visitors choose a consultation and a live time, then sign in to
 * confirm in the portal (only signed-in applicants can book). Nothing about the visitor
 * is asked for or stored here; the sign-in link carries only catalogue ids, the start
 * time and display choices (lib/utilities/booking-handoff.ts).
 */

const STEPS = ["Consultation", "Date and time", "Review and confirm"] as const;

const MEETING_MODES: Array<{ id: MeetingMode; label: string; description: string }> = [
  { id: "ONLINE_VIDEO", label: "Online video", description: "We send a video link with your confirmation." },
  { id: "PHONE", label: "Phone", description: "We call you at the time you choose." },
  {
    id: "IN_PERSON_MELBOURNE",
    label: "In person in Melbourne",
    description: BUSINESS_PLACEHOLDER.officeAddress,
  },
];

const TIMEZONES: Array<{ id: BookingTimezone; label: string }> = [
  { id: "Asia/Karachi", label: "Pakistan time" },
  { id: "Australia/Melbourne", label: "Melbourne time" },
];

/** How many days ahead the page offers times (in the display zone, from tomorrow). */
const DAYS_AHEAD = 14;

function utcIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** "4:00 am in Pakistan (next day)" */
function otherClockText(o: OtherSide): string {
  return `${o.clock} in ${o.place}${o.dayShift === "same day" ? "" : ` (${o.dayShift})`}`;
}

function UnsocialIcon({ kind, className }: { kind: OtherSide["unsocial"]; className?: string }) {
  if (!kind) return null;
  const Icon = kind === "early morning" ? Sunrise : Moon;
  return <Icon className={className} aria-hidden="true" />;
}

/** Times grouped by consultant, in the order the API returned them. */
function groupByConsultant(slots: AvailableSlotItem[]): Array<[string, AvailableSlotItem[]]> {
  const groups = new Map<string, { name: string; items: AvailableSlotItem[] }>();
  for (const s of slots) {
    const g = groups.get(s.consultant_user_id) ?? { name: s.consultant_name, items: [] };
    g.items.push(s);
    groups.set(s.consultant_user_id, g);
  }
  return [...groups.values()].map((g) => [g.name, g.items]);
}

const sameSlot = (a: AvailableSlotItem | null, b: AvailableSlotItem) =>
  a?.starts_at === b.starts_at && a?.consultant_user_id === b.consultant_user_id;

export function ConsultationBookingFlow() {
  const [step, setStep] = useState(0);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  const [types, setTypes] = useState<ConsultationTypeItem[]>([]);
  const [typesState, setTypesState] = useState<"loading" | "ready" | "error">("loading");
  const [typesAttempt, setTypesAttempt] = useState(0);
  const [typeId, setTypeId] = useState("");
  const [meetingMode, setMeetingMode] = useState<MeetingMode>("ONLINE_VIDEO");

  // Display zone: the visitor's own choice, else what their device suggests (worked out
  // when they reach step 2, in an event handler, so server and browser render the same).
  const [timezoneChoice, setTimezoneChoice] = useState<BookingTimezone | null>(null);
  const [detected, setDetected] = useState<{ tz: BookingTimezone; fromDevice: boolean } | null>(null);
  const timezone: BookingTimezone = timezoneChoice ?? detected?.tz ?? MELBOURNE_TZ;

  const [chosenDay, setChosenDay] = useState<string | null>(null);
  const [suitBothOnly, setSuitBothOnly] = useState(false);
  const [filterNote, setFilterNote] = useState<string | null>(null);
  const [slotsAttempt, setSlotsAttempt] = useState(0);
  // The last slot search result and the request it answers; while the current request has
  // no result yet, the times are loading. One search covers the whole two weeks, so
  // changing the day or the display zone needs no new request.
  const [slotResult, setSlotResult] = useState<{
    key: string;
    status: "ready" | "error";
    slots: AvailableSlotItem[];
  } | null>(null);
  const slotsKey = `${typeId}|${slotsAttempt}`;
  const slotsState = slotResult?.key === slotsKey ? slotResult.status : "loading";
  const allSlots = slotsState === "ready" ? slotResult!.slots : [];
  const [slot, setSlot] = useState<AvailableSlotItem | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);

  // Live consultation types.
  useEffect(() => {
    let active = true;
    fetch("/api/public/booking/consultation-types")
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json() as Promise<ConsultationTypeItem[]>;
      })
      .then((data) => {
        if (!active) return;
        setTypes(data);
        setTypeId((current) => (data.some((t) => t.id === current) ? current : (data[0]?.id ?? "")));
        setTypesState("ready");
      })
      .catch(() => active && setTypesState("error"));
    return () => {
      active = false;
    };
  }, [typesAttempt]);

  // Live times for the chosen type over the next two weeks (from step 2 on). The API reads
  // the dates as UTC days, so the window is a little wider than 14 local days.
  useEffect(() => {
    if (step < 1 || !typeId) return;
    let active = true;
    const key = `${typeId}|${slotsAttempt}`;
    const now = new Date();
    const params = new URLSearchParams({
      consultation_type_id: typeId,
      start_date: utcIsoDate(now),
      end_date: utcIsoDate(new Date(now.getTime() + (DAYS_AHEAD + 1) * 24 * 60 * 60 * 1000)),
      timezone: MELBOURNE_TZ,
    });
    fetch(`/api/public/booking/slots?${params.toString()}`)
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json() as Promise<{ slots?: AvailableSlotItem[] }>;
      })
      .then((data) => {
        if (!active) return;
        const loaded = data.slots ?? [];
        setSlotResult({ key, status: "ready", slots: loaded });
        // Keep the chosen time only if it is still offered.
        setSlot((current) => loaded.find((s) => sameSlot(current, s)) ?? null);
      })
      .catch(() => {
        if (!active) return;
        setSlotResult({ key, status: "error", slots: [] });
        setSlot(null);
      });
    return () => {
      active = false;
    };
  }, [step, typeId, slotsAttempt]);

  // Days and times in the display zone. Days without times stay listed (greyed), so
  // visitors see at a glance which days are free.
  const dayKeys = useMemo(() => upcomingDayKeys(new Date(), timezone, DAYS_AHEAD), [timezone]);
  const shown = allSlots.filter(
    (s) => dayKeys.includes(dayKey(s.starts_at, timezone)) && (!suitBothOnly || suitsBoth(s.starts_at))
  );
  const hiddenByFilter = suitBothOnly && shown.length === 0 && allSlots.some((s) => dayKeys.includes(dayKey(s.starts_at, timezone)));
  const days = summariseDays(shown, timezone, dayKeys);
  const firstFreeDay = days.find((d) => d.count > 0)?.key ?? null;
  const date = chosenDay && days.some((d) => d.key === chosenDay && d.count > 0) ? chosenDay : firstFreeDay;
  const dayInfo = days.find((d) => d.key === date);
  const daySlots = shown.filter((s) => dayKey(s.starts_at, timezone) === date);
  const next = firstAvailable(shown);

  function chooseTimezone(tz: BookingTimezone) {
    setTimezoneChoice(tz);
    // Stay on the chosen time's day, which can be a different date on the other clock.
    if (slot) setChosenDay(dayKey(slot.starts_at, tz));
  }

  function toggleSuitBoth(on: boolean) {
    setSuitBothOnly(on);
    if (on && slot && !suitsBoth(slot.starts_at)) {
      setSlot(null);
      setFilterNote("The time you chose is outside comfortable hours on one side, so it was cleared. Please choose another.");
    } else {
      setFilterNote(null);
    }
  }

  function chooseSlot(s: AvailableSlotItem) {
    setSlot(s);
    setChosenDay(dayKey(s.starts_at, timezone));
    setStepError(null);
    setFilterNote(null);
  }

  // Move focus to the new step's heading so keyboard and screen-reader users follow along.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    stepHeading.current?.focus();
  }, [step]);

  const type = types.find((t) => t.id === typeId);
  const mode = MEETING_MODES.find((m) => m.id === meetingMode)!;
  const slotOther = slot ? otherSide(slot.starts_at, timezone) : null;

  const signInHref = buildLoginToBookPath({
    consultationTypeId: typeId,
    startsAt: slot?.starts_at ?? "",
    consultantUserId: slot?.consultant_user_id,
    meetingMode,
    timezone,
  });

  function goTo(target: number) {
    setStepError(null);
    if (target === 1 && !detected) {
      const browserTz = browserTimeZone();
      setDetected({ tz: defaultBookingTimezone(browserTz), fromDevice: detectedFromDevice(browserTz) });
    }
    setStep(target);
  }

  function continueFromTime() {
    if (!slot) {
      setStepError("Choose a time to continue.");
      return;
    }
    goTo(2);
  }

  return (
    <section className="py-10 sm:py-14">
      <Container className="max-w-5xl">
        <h1 className="font-editorial text-3xl font-semibold text-[var(--hm-primary)] sm:text-4xl">
          Book a consultation
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-[var(--hm-ink-secondary)]">
          Choose a consultation and a time that suits you, then sign in to confirm. Times are shown
          in Pakistan and Melbourne time.
        </p>

        <ol aria-label="Booking steps" className="mt-8 grid grid-cols-3 gap-2">
          {STEPS.map((label, i) => {
            const done = i < step;
            const current = i === step;
            return (
              <li
                key={label}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "flex items-center gap-2 border-t-4 pt-2 text-sm",
                  current
                    ? "border-[var(--hm-primary)] font-semibold text-[var(--hm-ink-body)]"
                    : done
                      ? "border-[var(--hm-gold)] text-[var(--hm-ink-body)]"
                      : "border-[var(--hm-border-subtle)] text-[var(--hm-ink-muted)]"
                )}
              >
                <span
                  className={cn(
                    "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                    current
                      ? "bg-[var(--hm-primary)] text-white"
                      : done
                        ? "bg-[var(--hm-gold-tint)] text-[var(--hm-gold-deep)]"
                        : "bg-[var(--hm-bg-subtle)] text-[var(--hm-ink-muted)]"
                  )}
                  aria-hidden="true"
                >
                  {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span>
                  {label}
                  {done && <span className="sr-only"> (done)</span>}
                </span>
              </li>
            );
          })}
        </ol>

        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          <Card className="bg-white lg:col-span-8">
            <CardContent className="p-6 sm:p-8">
              <h2
                ref={stepHeading}
                tabIndex={-1}
                className="font-sans text-xl font-semibold text-[var(--hm-ink-body)]"
              >
                <span className="sr-only">
                  Step {step + 1} of {STEPS.length}:{" "}
                </span>
                {step === 0 && "What would you like to book?"}
                {step === 1 && "When suits you?"}
                {step === 2 && "Check your choices"}
              </h2>

              {step === 0 && (
                <div className="mt-6 space-y-8">
                  {typesState === "loading" && (
                    <p role="status" className="flex items-center gap-2 text-sm text-[var(--hm-ink-muted)]">
                      <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Loading consultations…
                    </p>
                  )}
                  {typesState === "error" && (
                    <div role="alert" className="rounded-[var(--hm-radius-md)] border border-[var(--hm-danger-border)] bg-[var(--hm-danger-bg)] p-4 text-sm text-[var(--hm-danger-fg)]">
                      <p>We couldn&apos;t load the consultations. Check your connection and try again.</p>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="mt-3"
                        onClick={() => {
                          setTypesState("loading");
                          setTypesAttempt((n) => n + 1);
                        }}
                      >
                        Try again
                      </Button>
                    </div>
                  )}
                  {typesState === "ready" && types.length === 0 && (
                    <p className="text-sm text-[var(--hm-ink-body)]">
                      Online booking isn&apos;t available right now. Please{" "}
                      <Link href="/contact" className="font-semibold text-[var(--hm-primary)] underline underline-offset-2">
                        send us an enquiry
                      </Link>{" "}
                      and we&apos;ll arrange a time with you.
                    </p>
                  )}
                  {typesState === "ready" && types.length > 0 && (
                    <ChoiceGroup legend="Consultation">
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        {types.map((t) => (
                          <ChoiceCard
                            key={t.id}
                            name="consultation-type"
                            value={t.id}
                            checked={t.id === typeId}
                            onChange={setTypeId}
                            title={t.name}
                            aside={`${t.duration_minutes} min`}
                          />
                        ))}
                      </div>
                    </ChoiceGroup>
                  )}

                  <ChoiceGroup legend="How would you like to meet?">
                    <div className="mt-3 grid gap-3">
                      {MEETING_MODES.map((m) => (
                        <ChoiceCard
                          key={m.id}
                          name="meeting-mode"
                          value={m.id}
                          checked={m.id === meetingMode}
                          onChange={(v) => setMeetingMode(v as MeetingMode)}
                          title={m.label}
                          description={m.description}
                        />
                      ))}
                    </div>
                  </ChoiceGroup>

                  <div className="flex justify-end">
                    <Button disabled={!type} onClick={() => goTo(1)}>
                      Continue
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}

              {step === 1 && (
                <div className="mt-6 space-y-8">
                  <ChoiceGroup legend="Show times in">
                    <p className="mt-1 text-sm text-[var(--hm-ink-muted)]">
                      {detected?.fromDevice && !timezoneChoice
                        ? `We chose ${placeName(timezone)} time because your device is set to it. `
                        : ""}
                      Every time also shows the other clock.
                    </p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {TIMEZONES.map((tz) => (
                        <ChoiceCard
                          key={tz.id}
                          name="timezone"
                          value={tz.id}
                          checked={tz.id === timezone}
                          onChange={(v) => chooseTimezone(v as BookingTimezone)}
                          title={tz.label}
                        />
                      ))}
                    </div>
                  </ChoiceGroup>

                  <div aria-live="polite" aria-busy={slotsState === "loading"} className="space-y-8">
                    {slotsState === "loading" && (
                      <p className="flex items-center gap-2 text-sm text-[var(--hm-ink-muted)]">
                        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Finding free times…
                      </p>
                    )}
                    {slotsState === "error" && (
                      <div className="rounded-[var(--hm-radius-md)] border border-[var(--hm-danger-border)] bg-[var(--hm-danger-bg)] p-4 text-sm text-[var(--hm-danger-fg)]">
                        <p>We couldn&apos;t load the free times.</p>
                        <Button
                          variant="secondary"
                          size="sm"
                          className="mt-3"
                          onClick={() => setSlotsAttempt((n) => n + 1)}
                        >
                          Try again
                        </Button>
                      </div>
                    )}

                    {slotsState === "ready" && (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          {next ? (
                            <Button variant="secondary" onClick={() => chooseSlot(next)}>
                              <Sparkles className="h-4 w-4" aria-hidden="true" />
                              Next available: {shortDayLabel(next.starts_at, timezone)},{" "}
                              {clockLabel(next.starts_at, timezone)}
                              <span className="sr-only"> {placeName(timezone)} time</span>
                            </Button>
                          ) : (
                            <span />
                          )}
                          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-[var(--hm-ink-body)]">
                            <input
                              type="checkbox"
                              checked={suitBothOnly}
                              onChange={(e) => toggleSuitBoth(e.target.checked)}
                              className="h-5 w-5 accent-[var(--hm-primary)]"
                            />
                            Only times that suit both Pakistan and Melbourne
                            <span className="sr-only">(8 am to 9 pm on both clocks)</span>
                          </label>
                        </div>
                        {filterNote && (
                          <p className="text-sm font-semibold text-[var(--hm-warning-fg)]">{filterNote}</p>
                        )}

                        {shown.length === 0 ? (
                          <div className="flex items-start gap-3 rounded-[var(--hm-radius-md)] border border-dashed border-[var(--hm-border-strong)] p-4 text-sm text-[var(--hm-ink-body)]">
                            <CalendarX className="mt-0.5 h-5 w-5 shrink-0 text-[var(--hm-slate)]" aria-hidden="true" />
                            {hiddenByFilter ? (
                              <p>
                                No times in the next two weeks fall between 8 am and 9 pm on both clocks. Turn off the
                                filter to see every free time.
                              </p>
                            ) : (
                              <p>
                                There are no free times in the next two weeks. Please{" "}
                                <Link href="/contact" className="font-semibold text-[var(--hm-primary)] underline underline-offset-2">
                                  send us an enquiry
                                </Link>{" "}
                                and we&apos;ll arrange a time with you.
                              </p>
                            )}
                          </div>
                        ) : (
                          <>
                            <ChoiceGroup legend="Day">
                              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-7">
                                {days.map((d) => {
                                  const empty = d.count === 0;
                                  return (
                                    <label
                                      key={d.key}
                                      className={cn(
                                        "relative flex min-h-16 flex-col items-center justify-center rounded-[var(--hm-radius-md)] border px-1 py-2 text-center text-sm",
                                        empty
                                          ? "cursor-not-allowed border-dashed border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] text-[var(--hm-ink-muted)]"
                                          : "cursor-pointer border-[var(--hm-border-strong)] bg-white hover:bg-[var(--hm-bg-subtle)]",
                                        "has-[:checked]:border-[var(--hm-primary)] has-[:checked]:bg-[var(--hm-primary)] has-[:checked]:text-white",
                                        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--hm-focus)]"
                                      )}
                                    >
                                      <input
                                        type="radio"
                                        name="day"
                                        value={d.key}
                                        checked={d.key === date}
                                        disabled={empty}
                                        onChange={() => setChosenDay(d.key)}
                                        className="sr-only"
                                        aria-label={`${d.label}, ${empty ? "no free times" : plural(d.count, "free time")}`}
                                      />
                                      <span className="font-semibold" aria-hidden="true">{d.weekday}</span>
                                      <span aria-hidden="true">{d.day}</span>
                                      <span aria-hidden="true" className="mt-0.5 text-xs">
                                        {empty ? "No times" : plural(d.count, "time")}
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            </ChoiceGroup>

                            {dayInfo && (
                              <ChoiceGroup legend={`Times on ${dayInfo.label}, ${placeName(timezone)} time`}>
                                <div className="mt-3 space-y-5">
                                  {groupByConsultant(daySlots).map(([consultant, group]) => (
                                    <div key={consultant}>
                                      <p className="text-sm font-semibold text-[var(--hm-ink-body)]">With {consultant}</p>
                                      {groupByPartOfDay(group, timezone).map(([part, items]) => (
                                        <div key={part} role="group" aria-label={`${part}, with ${consultant}`} className="mt-3">
                                          <p aria-hidden="true" className="text-xs font-semibold uppercase tracking-wide text-[var(--hm-ink-muted)]">
                                            {part}
                                          </p>
                                          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                                            {items.map((s) => {
                                              const o = otherSide(s.starts_at, timezone);
                                              return (
                                                <label
                                                  key={`${s.consultant_user_id}-${s.starts_at}`}
                                                  className={cn(
                                                    "group relative flex min-h-14 cursor-pointer flex-col items-start justify-center rounded-[var(--hm-radius-md)] border border-[var(--hm-border-strong)] bg-white px-3 py-2 text-left text-sm text-[var(--hm-ink-body)] hover:bg-[var(--hm-bg-subtle)]",
                                                    "has-[:checked]:border-[var(--hm-primary)] has-[:checked]:bg-[var(--hm-primary)] has-[:checked]:text-white",
                                                    "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--hm-focus)]"
                                                  )}
                                                >
                                                  <input
                                                    type="radio"
                                                    name="time"
                                                    value={`${s.consultant_user_id}|${s.starts_at}`}
                                                    checked={sameSlot(slot, s)}
                                                    onChange={() => chooseSlot(s)}
                                                    className="sr-only"
                                                    aria-label={`${describeSlot(s.starts_at, timezone)}, with ${s.consultant_name}`}
                                                  />
                                                  <span aria-hidden="true" className="font-semibold">
                                                    {clockLabel(s.starts_at, timezone)}
                                                  </span>
                                                  <span aria-hidden="true" className="text-xs text-[var(--hm-ink-muted)] group-has-[:checked]:text-white">
                                                    {otherClockText(o)}
                                                  </span>
                                                  {o.unsocial && (
                                                    <span
                                                      aria-hidden="true"
                                                      className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-[var(--hm-warning-fg)] group-has-[:checked]:text-white"
                                                    >
                                                      <UnsocialIcon kind={o.unsocial} className="h-3.5 w-3.5" />
                                                      {o.unsocial[0].toUpperCase() + o.unsocial.slice(1)} there
                                                    </span>
                                                  )}
                                                </label>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  ))}
                                </div>
                              </ChoiceGroup>
                            )}
                          </>
                        )}

                        {slot && slotOther && (
                          <p className="rounded-[var(--hm-radius-md)] bg-[var(--hm-sage)] px-4 py-3 text-sm text-[var(--hm-ink-body)]">
                            <span className="font-semibold">
                              Chosen: {shortDayLabel(slot.starts_at, timezone)}, {clockLabel(slot.starts_at, timezone)}{" "}
                              {placeName(timezone)} time
                            </span>
                            , which is {otherClockText(slotOther)}.
                            {slotOther.unsocial && (
                              <span className="mt-1 flex items-center gap-1.5 font-semibold text-[var(--hm-warning-fg)]">
                                <UnsocialIcon kind={slotOther.unsocial} className="h-4 w-4" />
                                That is {slotOther.unsocial} in {slotOther.place}.
                              </span>
                            )}
                          </p>
                        )}
                      </>
                    )}
                  </div>

                  {stepError && (
                    <p role="alert" className="text-sm font-semibold text-[var(--hm-danger-fg)]">
                      {stepError}
                    </p>
                  )}

                  <div className="flex flex-wrap justify-between gap-3">
                    <Button variant="secondary" onClick={() => goTo(0)}>
                      Back
                    </Button>
                    <Button onClick={continueFromTime}>
                      Continue
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}

              {step === 2 && slot && slotOther && (
                <div className="mt-6 space-y-6">
                  <dl className="divide-y divide-[var(--hm-border-subtle)] rounded-[var(--hm-radius-md)] border border-[var(--hm-border-subtle)] text-sm">
                    {[
                      ["Consultation", type ? `${type.name} (${type.duration_minutes} min)` : ""],
                      ["Meeting", mode.label],
                      ["Day", dayLabel(slot.starts_at, timezone)],
                      [
                        "Time",
                        <span key="t">
                          {clockLabel(slot.starts_at, timezone)} {placeName(timezone)} time
                          <span className="block text-[var(--hm-ink-muted)]">
                            {otherClockText(slotOther)}
                            {slotOther.unsocial ? ` (${slotOther.unsocial} there)` : ""}
                          </span>
                        </span>,
                      ],
                      ["With", slot.consultant_name],
                    ].map(([term, value]) => (
                      <div key={term as string} className="grid gap-1 px-4 py-3 sm:grid-cols-3">
                        <dt className="font-semibold text-[var(--hm-ink-body)]">{term}</dt>
                        <dd className="text-[var(--hm-ink-body)] sm:col-span-2">{value}</dd>
                      </div>
                    ))}
                  </dl>

                  <div className="rounded-[var(--hm-radius-md)] bg-[var(--hm-sage)] p-4 text-sm leading-relaxed text-[var(--hm-ink-body)]">
                    <p className="font-semibold">This time is not booked yet.</p>
                    <p className="mt-1">
                      Sign in and your choices open in your account, ready to confirm. If someone
                      books this time first, you can pick another. We email you once it&apos;s confirmed.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <Button variant="secondary" onClick={() => goTo(1)}>
                      Back
                    </Button>
                    <Link href={signInHref} className={buttonVariants({ variant: "primary", size: "lg" })}>
                      Sign in to confirm
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                  <p className="text-sm text-[var(--hm-ink-muted)]">
                    New here?{" "}
                    <Link href="/register" className="font-semibold text-[var(--hm-primary)] underline underline-offset-2">
                      Create an account
                    </Link>
                    , confirm your email, then book from your account.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <aside aria-label="About your consultation" className="space-y-4 lg:col-span-4">
            <Card className="bg-white">
              <CardContent className="flex items-center gap-4 p-5">
                <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-full border-2 border-[var(--hm-gold-soft)] bg-[var(--hm-primary)]">
                  <Image
                    src={BUSINESS_PLACEHOLDER.leadConsultantPhoto.src}
                    alt=""
                    width={BUSINESS_PLACEHOLDER.leadConsultantPhoto.width}
                    height={BUSINESS_PLACEHOLDER.leadConsultantPhoto.height}
                    sizes="64px"
                    className="h-full w-full object-cover object-top"
                  />
                </div>
                <div>
                  <p className="font-semibold text-[var(--hm-ink-body)]">{BUSINESS_PLACEHOLDER.leadConsultantName}</p>
                  <p className="text-sm text-[var(--hm-ink-muted)]">
                    Registered migration agent · {BUSINESS_PLACEHOLDER.marnDisplay}
                  </p>
                </div>
              </CardContent>
            </Card>
            <Card className="bg-white">
              <CardContent className="p-5">
                <h2 className="font-sans text-base font-semibold text-[var(--hm-ink-body)]">Good to know</h2>
                <ul className="mt-3 space-y-2.5 text-sm text-[var(--hm-ink-body)]">
                  {[
                    "Nothing is booked until you confirm after signing in.",
                    "You don't need any documents to book. If we need some, you upload them securely in your account.",
                    "Every time is shown in both Pakistan and Melbourne time.",
                  ].map((item) => (
                    <li key={item} className="flex gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </aside>
        </div>
      </Container>
    </section>
  );
}
