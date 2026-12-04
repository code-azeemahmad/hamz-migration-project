"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CalendarX, Check, LoaderCircle } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ChoiceCard, ChoiceGroup } from "@/components/ui/choice";
import { Container } from "@/components/ui/container";
import { BUSINESS_PLACEHOLDER } from "@/lib/mock-data/public-content";
import { formatDualTimezoneInstant } from "@/lib/utilities/timezone";
import {
  buildLoginToBookPath,
  type BookingTimezone,
  type MeetingMode,
} from "@/lib/utilities/booking-handoff";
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

function localIsoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function nextDays(count: number): Array<{ isoDate: string; weekday: string; day: string }> {
  const today = new Date();
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i + 1);
    return {
      isoDate: localIsoDate(d),
      weekday: d.toLocaleDateString("en-AU", { weekday: "short" }),
      day: d.toLocaleDateString("en-AU", { day: "numeric", month: "short" }),
    };
  });
}

function longDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-AU", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

/** Both clocks for one start time, the chosen zone first. */
function describeTime(startsAt: string, tz: BookingTimezone) {
  const t = formatDualTimezoneInstant(new Date(startsAt));
  const shift = t.dayShiftLabel === "+1d" ? "next day" : "same day";
  return tz === "Asia/Karachi"
    ? {
        clock: t.karachiTime,
        main: `${t.karachiTime} PKT`,
        other: `${t.melbourneTime} ${t.melbourneZone} in Melbourne (${shift})`,
      }
    : {
        clock: t.melbourneTime,
        main: `${t.melbourneTime} ${t.melbourneZone}`,
        other: `${t.karachiTime} PKT in Pakistan (${shift})`,
      };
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
  const days = useMemo(() => nextDays(14), []);
  const [step, setStep] = useState(0);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  const [types, setTypes] = useState<ConsultationTypeItem[]>([]);
  const [typesState, setTypesState] = useState<"loading" | "ready" | "error">("loading");
  const [typesAttempt, setTypesAttempt] = useState(0);
  const [typeId, setTypeId] = useState("");
  const [meetingMode, setMeetingMode] = useState<MeetingMode>("ONLINE_VIDEO");

  const [timezone, setTimezone] = useState<BookingTimezone>("Australia/Melbourne");
  const [date, setDate] = useState(days[0].isoDate);
  const [slotsAttempt, setSlotsAttempt] = useState(0);
  // The last slot search result and the request it answers; while the current request has
  // no result yet, the times are loading.
  const [slotResult, setSlotResult] = useState<{
    key: string;
    status: "ready" | "error";
    slots: AvailableSlotItem[];
  } | null>(null);
  const slotsKey = `${typeId}|${date}|${timezone}|${slotsAttempt}`;
  const slotsState = slotResult?.key === slotsKey ? slotResult.status : "loading";
  const slots = slotsState === "ready" ? slotResult!.slots : [];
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

  // Live times for the chosen type, day and display zone (from step 2 on).
  useEffect(() => {
    if (step < 1 || !typeId) return;
    let active = true;
    const key = `${typeId}|${date}|${timezone}|${slotsAttempt}`;
    const params = new URLSearchParams({
      consultation_type_id: typeId,
      start_date: date,
      end_date: date,
      timezone,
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
  }, [step, typeId, date, timezone, slotsAttempt]);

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
  const slotTime = slot ? describeTime(slot.starts_at, timezone) : null;

  const signInHref = buildLoginToBookPath({
    consultationTypeId: typeId,
    startsAt: slot?.starts_at ?? "",
    consultantUserId: slot?.consultant_user_id,
    meetingMode,
    timezone,
  });

  function goTo(next: number) {
    setStepError(null);
    setStep(next);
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
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {TIMEZONES.map((tz) => (
                        <ChoiceCard
                          key={tz.id}
                          name="timezone"
                          value={tz.id}
                          checked={tz.id === timezone}
                          onChange={(v) => setTimezone(v as BookingTimezone)}
                          title={tz.label}
                        />
                      ))}
                    </div>
                  </ChoiceGroup>

                  <ChoiceGroup legend="Day">
                    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-7">
                      {days.map((d) => (
                        <label
                          key={d.isoDate}
                          className={cn(
                            "relative flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-[var(--hm-radius-md)] border border-[var(--hm-border-strong)] bg-white px-1 py-2 text-center text-sm hover:bg-[var(--hm-bg-subtle)]",
                            "has-[:checked]:border-[var(--hm-primary)] has-[:checked]:bg-[var(--hm-primary)] has-[:checked]:text-white",
                            "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--hm-focus)]"
                          )}
                        >
                          <input
                            type="radio"
                            name="day"
                            value={d.isoDate}
                            checked={d.isoDate === date}
                            onChange={() => setDate(d.isoDate)}
                            className="sr-only"
                            aria-label={longDate(d.isoDate)}
                          />
                          <span className="font-semibold" aria-hidden="true">{d.weekday}</span>
                          <span aria-hidden="true">{d.day}</span>
                        </label>
                      ))}
                    </div>
                  </ChoiceGroup>

                  <ChoiceGroup legend={`Times on ${longDate(date)}, ${timezone === "Asia/Karachi" ? "Pakistan" : "Melbourne"} time`}>
                    <div className="mt-3" aria-live="polite" aria-busy={slotsState === "loading"}>
                      {slotsState === "loading" && (
                        <p className="flex items-center gap-2 text-sm text-[var(--hm-ink-muted)]">
                          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                          Finding free times…
                        </p>
                      )}
                      {slotsState === "error" && (
                        <div className="rounded-[var(--hm-radius-md)] border border-[var(--hm-danger-border)] bg-[var(--hm-danger-bg)] p-4 text-sm text-[var(--hm-danger-fg)]">
                          <p>We couldn&apos;t load the times for this day.</p>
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
                      {slotsState === "ready" && slots.length === 0 && (
                        <div className="flex items-start gap-3 rounded-[var(--hm-radius-md)] border border-dashed border-[var(--hm-border-strong)] p-4 text-sm text-[var(--hm-ink-body)]">
                          <CalendarX className="mt-0.5 h-5 w-5 shrink-0 text-[var(--hm-slate)]" aria-hidden="true" />
                          <p>No free times on this day. Please choose another day.</p>
                        </div>
                      )}
                      {slotsState === "ready" && slots.length > 0 && (
                        <div className="space-y-5">
                          {groupByConsultant(slots).map(([consultant, group]) => (
                            <div key={consultant}>
                              <p className="text-sm font-semibold text-[var(--hm-ink-body)]">With {consultant}</p>
                              <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                                {group.map((s) => {
                                  const t = describeTime(s.starts_at, timezone);
                                  return (
                                    <label
                                      key={`${s.consultant_user_id}-${s.starts_at}`}
                                      className={cn(
                                        "relative flex min-h-11 cursor-pointer items-center justify-center rounded-[var(--hm-radius-md)] border border-[var(--hm-border-strong)] bg-white px-2 text-sm font-medium text-[var(--hm-ink-body)] hover:bg-[var(--hm-bg-subtle)]",
                                        "has-[:checked]:border-[var(--hm-primary)] has-[:checked]:bg-[var(--hm-primary)] has-[:checked]:text-white",
                                        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--hm-focus)]"
                                      )}
                                    >
                                      <input
                                        type="radio"
                                        name="time"
                                        value={`${s.consultant_user_id}|${s.starts_at}`}
                                        checked={sameSlot(slot, s)}
                                        onChange={() => {
                                          setSlot(s);
                                          setStepError(null);
                                        }}
                                        className="sr-only"
                                        aria-label={`${t.main}, ${t.other}, with ${s.consultant_name}`}
                                      />
                                      <span aria-hidden="true">{t.clock}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                          {slotTime && (
                            <p className="rounded-[var(--hm-radius-md)] bg-[var(--hm-sage)] px-4 py-3 text-sm text-[var(--hm-ink-body)]">
                              <span className="font-semibold">Chosen: {slotTime.main}</span>, which is{" "}
                              {slotTime.other}.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </ChoiceGroup>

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

              {step === 2 && slot && slotTime && (
                <div className="mt-6 space-y-6">
                  <dl className="divide-y divide-[var(--hm-border-subtle)] rounded-[var(--hm-radius-md)] border border-[var(--hm-border-subtle)] text-sm">
                    {[
                      ["Consultation", type ? `${type.name} (${type.duration_minutes} min)` : ""],
                      ["Meeting", mode.label],
                      ["Day", longDate(date)],
                      ["Time", <span key="t">{slotTime.main}<span className="block text-[var(--hm-ink-muted)]">{slotTime.other}</span></span>],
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
