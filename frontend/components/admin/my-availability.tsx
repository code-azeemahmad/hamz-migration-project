"use client";

import { useId, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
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
import { bffClient } from "@/lib/bff-client";
import { useBffQuery } from "@/lib/hooks/use-bff-query";
import { useMountTime } from "@/lib/hooks/use-now";
import { formatDateTime } from "@/lib/utilities/format";

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const DEFAULT_TZ = "Australia/Melbourne";

const hhmm = (t: string) => t.slice(0, 5);

/** A datetime-local value ("2026-12-10T09:00") read in the browser's zone, as an ISO instant. */
function localToIso(value: string): string {
  return new Date(value).toISOString();
}

/**
 * The signed-in consultant's weekly consultation hours and time off (HM-039).
 *
 * Public booking offers slots inside these hours, minus time off, existing appointments and
 * the minimum notice. The server scopes every rule to the caller; nobody edits another
 * consultant's hours here.
 */
export function MyAvailability() {
  const { isAuthenticated } = useAuth();
  const ids = useId();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const mountedAt = useMountTime();

  const [day, setDay] = useState(0);
  const [start, setStart] = useState("10:00");
  const [end, setEnd] = useState("16:00");
  const [tz, setTz] = useState(DEFAULT_TZ);

  const [offStart, setOffStart] = useState("");
  const [offEnd, setOffEnd] = useState("");
  const [offReason, setOffReason] = useState("");

  const rules = useBffQuery(() => bffClient.getMyAvailability(), [], isAuthenticated);
  const blackouts = useBffQuery(() => bffClient.getMyBlackouts(), [], isAuthenticated);

  const sortedRules = [...(rules.data ?? [])].sort(
    (a, b) => a.day_of_week - b.day_of_week || a.local_start_time.localeCompare(b.local_start_time),
  );
  const upcomingOff = [...(blackouts.data ?? [])]
    .filter((b) => new Date(b.ends_at).getTime() > mountedAt)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  const run = async (
    action: () => Promise<{ error: { detail: string } | null }>,
    success: string,
    after: () => Promise<void>,
  ) => {
    setBusy(true);
    setNotice(null);
    const res = await action();
    setBusy(false);
    if (res.error) {
      setNotice({ tone: "error", message: res.error.detail });
      return false;
    }
    setNotice({ tone: "success", message: success });
    await after();
    return true;
  };

  const addRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (end <= start) {
      setNotice({ tone: "error", message: "The end time must be after the start time." });
      return;
    }
    await run(
      () =>
        bffClient.addMyAvailability({
          day_of_week: day,
          local_start_time: `${start}:00`,
          local_end_time: `${end}:00`,
          iana_timezone: tz.trim() || DEFAULT_TZ,
        }),
      `Added ${DAYS[day]} ${start}–${end}.`,
      rules.reload,
    );
  };

  const addTimeOff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offStart || !offEnd || offEnd <= offStart) {
      setNotice({ tone: "error", message: "Choose a start and an end after it." });
      return;
    }
    const ok = await run(
      () =>
        bffClient.addMyBlackout({
          starts_at: localToIso(offStart),
          ends_at: localToIso(offEnd),
          reason: offReason.trim() || undefined,
        }),
      "Time off added.",
      blackouts.reload,
    );
    if (ok) {
      setOffStart("");
      setOffEnd("");
      setOffReason("");
    }
  };

  return (
    <Card className="bg-white">
      <CardHeader>
        <CardTitle as="h2" className="text-base">
          My consultation hours
        </CardTitle>
        <p className="text-xs text-[var(--hm-ink-muted)]">
          The public booking page offers slots inside these weekly hours, except during time off
          and existing appointments.
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

        <section aria-labelledby={`${ids}-weekly`} className="space-y-3">
          <h3 id={`${ids}-weekly`} className="text-sm font-semibold text-[var(--hm-ink-body)]">
            Weekly hours
          </h3>
          {rules.isLoading ? (
            <LoadingState />
          ) : rules.error ? (
            <ErrorState error={rules.error} onRetry={rules.reload} />
          ) : sortedRules.length === 0 ? (
            <EmptyState title="No weekly hours yet">
              Until you add hours, the booking page offers no slots with you.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-[var(--hm-border-subtle)] text-sm" data-testid="availability-rules">
              {sortedRules.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                  <span>
                    <strong>{DAYS[r.day_of_week]}</strong> {hhmm(r.local_start_time)}–
                    {hhmm(r.local_end_time)}{" "}
                    <span className="text-xs text-[var(--hm-ink-muted)]">({r.iana_timezone})</span>
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    aria-label={`Remove ${DAYS[r.day_of_week]} ${hhmm(r.local_start_time)}–${hhmm(r.local_end_time)}`}
                    onClick={() =>
                      void run(() => bffClient.deleteMyAvailability(r.id), "Hours removed.", rules.reload)
                    }
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={addRule} className="grid grid-cols-2 gap-3 sm:grid-cols-5 sm:items-end">
            <div>
              <label htmlFor={`${ids}-day`} className={labelClass}>
                Day
              </label>
              <select
                id={`${ids}-day`}
                className={fieldClass}
                value={day}
                onChange={(e) => setDay(Number(e.target.value))}
              >
                {DAYS.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${ids}-start`} className={labelClass}>
                From
              </label>
              <input
                id={`${ids}-start`}
                type="time"
                required
                className={fieldClass}
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor={`${ids}-end`} className={labelClass}>
                To
              </label>
              <input
                id={`${ids}-end`}
                type="time"
                required
                className={fieldClass}
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor={`${ids}-tz`} className={labelClass}>
                Time zone
              </label>
              <input
                id={`${ids}-tz`}
                type="text"
                required
                className={fieldClass}
                value={tz}
                onChange={(e) => setTz(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={busy}>
              Add hours
            </Button>
          </form>
        </section>

        <section aria-labelledby={`${ids}-off`} className="space-y-3">
          <h3 id={`${ids}-off`} className="text-sm font-semibold text-[var(--hm-ink-body)]">
            Time off
          </h3>
          {blackouts.isLoading ? (
            <LoadingState />
          ) : blackouts.error ? (
            <ErrorState error={blackouts.error} onRetry={blackouts.reload} />
          ) : upcomingOff.length === 0 ? (
            <p className="text-xs text-[var(--hm-ink-muted)]">No upcoming time off.</p>
          ) : (
            <ul className="divide-y divide-[var(--hm-border-subtle)] text-sm" data-testid="blackouts">
              {upcomingOff.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 py-2">
                  <span>
                    {formatDateTime(b.starts_at)} – {formatDateTime(b.ends_at)}
                    {b.reason ? ` · ${b.reason}` : ""}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      void run(() => bffClient.deleteMyBlackout(b.id), "Time off removed.", blackouts.reload)
                    }
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={addTimeOff} className="grid grid-cols-1 gap-3 sm:grid-cols-4 sm:items-end">
            <div>
              <label htmlFor={`${ids}-off-start`} className={labelClass}>
                From (your local time)
              </label>
              <input
                id={`${ids}-off-start`}
                type="datetime-local"
                className={fieldClass}
                value={offStart}
                onChange={(e) => setOffStart(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor={`${ids}-off-end`} className={labelClass}>
                Until
              </label>
              <input
                id={`${ids}-off-end`}
                type="datetime-local"
                className={fieldClass}
                value={offEnd}
                onChange={(e) => setOffEnd(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor={`${ids}-off-reason`} className={labelClass}>
                Note (optional, staff only)
              </label>
              <input
                id={`${ids}-off-reason`}
                type="text"
                maxLength={255}
                className={fieldClass}
                value={offReason}
                onChange={(e) => setOffReason(e.target.value)}
              />
            </div>
            <Button type="submit" variant="secondary" disabled={busy}>
              Add time off
            </Button>
          </form>
        </section>
      </CardContent>
    </Card>
  );
}
