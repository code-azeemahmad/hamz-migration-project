"use client";

import { useId, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ErrorState,
  LoadingState,
  NoticeBanner,
  SectionHeader,
  fieldClass,
  labelClass,
  type Notice,
} from "@/components/workspace/workspace-ui";
import { bffClient } from "@/lib/bff-client";
import { useBffQuery } from "@/lib/hooks/use-bff-query";
import { formatStatus } from "@/lib/utilities/format";

const MIN_PASSWORD_LENGTH = 12;

export function PortalAccount() {
  const { isAuthenticated, logout } = useAuth();
  const profile = useBffQuery(() => bffClient.getApplicantProfile(), [], isAuthenticated);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);

  const signOutEverywhere = async () => {
    setRevoking(true);
    const res = await bffClient.revokeAllSessions();
    setRevoking(false);
    setConfirmingSignOut(false);
    if (res.error) {
      setNotice({ tone: "error", message: res.error.detail });
      return;
    }
    await logout();
  };

  return (
    <div className="space-y-6">
      <SectionHeader title="Account & security" />
      <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

      <Card className="bg-white">
        <CardHeader>
          <CardTitle as="h2" className="text-base">Your details</CardTitle>
        </CardHeader>
        <CardContent>
          {profile.isLoading ? (
            <LoadingState />
          ) : profile.error ? (
            <ErrorState error={profile.error} onRetry={profile.reload} />
          ) : profile.data ? (
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <Detail label="Name" value={profile.data.full_name} />
              <Detail label="Email" value={profile.data.email} />
              <Detail label="Timezone" value={profile.data.preferred_timezone} />
              <Detail label="Account status" value={formatStatus(profile.data.status)} />
            </dl>
          ) : null}
          <p className="mt-4 text-sm text-[var(--hm-ink-muted)]">
            To change your name or email, please contact us so we can verify the change.
          </p>
        </CardContent>
      </Card>

      <Card className="bg-white">
        <CardHeader>
          <CardTitle as="h2" className="text-base">Change password</CardTitle>
        </CardHeader>
        <CardContent>
          <ChangePasswordForm onNotice={setNotice} />
        </CardContent>
      </Card>

      <Card className="bg-white">
        <CardHeader>
          <CardTitle as="h2" className="text-base">Sessions</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-[var(--hm-ink-body)]">
            Signed in on a shared or lost device? Sign out everywhere, including this browser.
          </p>
          <Button variant="secondary" size="sm" onClick={() => setConfirmingSignOut(true)}>
            Sign out of all devices
          </Button>
          <ConfirmDialog
            open={confirmingSignOut}
            title="Sign out of all devices?"
            confirmLabel="Sign out everywhere"
            tone="danger"
            busy={revoking}
            onConfirm={() => void signOutEverywhere()}
            onCancel={() => setConfirmingSignOut(false)}
          >
            You will be signed out on every phone, tablet and computer, including this one, and
            will need to sign in again.
          </ConfirmDialog>
        </CardContent>
      </Card>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-[var(--hm-ink-muted)]">{label}</dt>
      <dd className="font-medium text-[var(--hm-ink-body)]">{value}</dd>
    </div>
  );
}

function ChangePasswordForm({ onNotice }: { onNotice: (n: Notice) => void }) {
  const id = useId();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next.length < MIN_PASSWORD_LENGTH) {
      setError(`New password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (next !== confirm) {
      setError("The new passwords do not match.");
      return;
    }
    setError(null);
    setSubmitting(true);
    const res = await bffClient.changePassword({ current_password: current, new_password: next });
    setSubmitting(false);
    if (res.error) {
      setError(res.error.detail || "Your password could not be changed.");
      return;
    }
    setCurrent("");
    setNext("");
    setConfirm("");
    onNotice({ tone: "success", message: "Your password has been changed." });
  };

  return (
    <form onSubmit={submit} className="grid max-w-md gap-3" noValidate>
      <div>
        <label htmlFor={`${id}-current`} className={labelClass}>
          Current password
        </label>
        <input
          id={`${id}-current`}
          type="password"
          autoComplete="current-password"
          className={fieldClass}
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
      </div>
      <div>
        <label htmlFor={`${id}-new`} className={labelClass}>
          New password (at least {MIN_PASSWORD_LENGTH} characters)
        </label>
        <input
          id={`${id}-new`}
          type="password"
          autoComplete="new-password"
          className={fieldClass}
          value={next}
          onChange={(e) => setNext(e.target.value)}
        />
      </div>
      <div>
        <label htmlFor={`${id}-confirm`} className={labelClass}>
          Confirm new password
        </label>
        <input
          id={`${id}-confirm`}
          type="password"
          autoComplete="new-password"
          className={fieldClass}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-[var(--hm-danger-fg)]">
          {error}
        </p>
      )}
      <div>
        <Button type="submit" size="sm" disabled={submitting || !current || !next}>
          {submitting ? "Saving…" : "Change password"}
        </Button>
      </div>
    </form>
  );
}
