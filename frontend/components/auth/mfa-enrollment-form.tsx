"use client";

import { useState } from "react";
import { ShieldAlert, Smartphone } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { bffClient } from "@/lib/bff-client";

type Step = "intro" | "key" | "recovery";

function groupKey(secret: string): string {
  return secret.replace(/(.{4})/g, "$1 ").trim();
}

/**
 * First staff sign-in: set up an authenticator app (HM-039).
 *
 * The setup key and recovery codes live only in component state: never in storage, logs or
 * the URL. The server allows enrolment from a password-only session only while the account
 * has no authenticator, so this cannot be used to replace an existing one.
 */
export function MfaEnrollmentForm({
  onSuccess,
  onCancel,
}: {
  onSuccess?: () => void;
  onCancel?: () => void;
}) {
  const { refreshUser, logout } = useAuth();
  const [step, setStep] = useState<Step>("intro");
  const [secret, setSecret] = useState("");
  const [uri, setUri] = useState("");
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const begin = async () => {
    setErrorMsg(null);
    setBusy(true);
    const { data, error } = await bffClient.mfaEnroll();
    setBusy(false);
    if (error || !data) {
      setErrorMsg(
        error?.error === "MFA_REQUIRED"
          ? "This account already has an authenticator. Go back and enter its code, or a recovery code."
          : error?.detail || "Could not start authenticator setup. Please try again.",
      );
      return;
    }
    setSecret(data.secret_base32);
    setUri(data.provisioning_uri);
    setStep("key");
  };

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    const { data, error } = await bffClient.mfaConfirm(code.trim());
    setBusy(false);
    if (error || !data) {
      setErrorMsg(error?.detail || "That code did not match. Check the time on your phone and try again.");
      return;
    }
    setSecret("");
    setUri("");
    setRecoveryCodes(data.recovery_codes);
    setStep("recovery");
  };

  const finish = async () => {
    setBusy(true);
    await refreshUser();
    setRecoveryCodes([]);
    setBusy(false);
    onSuccess?.();
  };

  return (
    <Card className="w-full max-w-md mx-auto bg-white shadow-md border border-[var(--hm-border-subtle)]">
      <CardHeader className="space-y-1 text-center pb-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--hm-gold-soft)]/20 text-[var(--hm-gold-deep)]">
          <Smartphone className="h-6 w-6" />
        </div>
        <CardTitle as="h1" className="font-serif text-2xl font-bold text-[var(--hm-primary)]">
          Set Up Two-Factor Authentication
        </CardTitle>
        <p className="text-xs text-[var(--hm-ink-muted)]">
          Staff accounts need an authenticator app, such as Google Authenticator, Microsoft
          Authenticator or 1Password. You will enter a code from it each time you sign in.
        </p>
      </CardHeader>
      <CardContent>
        {errorMsg && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-md border border-[var(--hm-danger-border)] bg-[var(--hm-danger-bg)] p-3 text-xs text-[var(--hm-danger-fg)]"
          >
            <ShieldAlert className="h-4 w-4 shrink-0 text-[var(--hm-danger-fg)] mt-0.5" />
            <div>{errorMsg}</div>
          </div>
        )}

        {step === "intro" && (
          <div className="space-y-4">
            <Button
              type="button"
              onClick={begin}
              disabled={busy}
              className="w-full bg-[var(--hm-primary)] text-white hover:bg-[var(--hm-primary)]/90"
            >
              {busy ? "Preparing..." : "Show my setup key"}
            </Button>
          </div>
        )}

        {step === "key" && (
          <form onSubmit={confirm} className="space-y-4">
            <ol className="list-decimal space-y-2 pl-5 text-xs text-[var(--hm-ink-body)]">
              <li>
                In your authenticator app, choose <strong>Add account</strong>, then{" "}
                <strong>Enter a setup key</strong> (time-based).
              </li>
              <li>Enter this key. Keep it private; it is shown only now.</li>
            </ol>
            <p
              data-testid="mfa-setup-key"
              className="select-all break-all rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-3 text-center font-mono text-sm tracking-wider text-[var(--hm-ink-body)]"
            >
              {groupKey(secret)}
            </p>
            <p className="text-center text-xs">
              <a href={uri} className="text-[var(--hm-gold-deep)] hover:underline">
                On this phone? Open in authenticator app
              </a>
            </p>
            <div>
              <label
                htmlFor="mfa-enrol-code"
                className="block text-xs font-semibold text-[var(--hm-ink-body)] uppercase tracking-wider mb-1"
              >
                6-digit code from the app
              </label>
              <input
                id="mfa-enrol-code"
                type="text"
                inputMode="numeric"
                required
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456"
                className="w-full text-center tracking-widest font-mono text-lg rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] py-2.5 px-3 text-[var(--hm-ink-body)] focus:border-[var(--hm-primary)]"
              />
            </div>
            <Button
              type="submit"
              disabled={busy || !code.trim()}
              className="w-full bg-[var(--hm-primary)] text-white hover:bg-[var(--hm-primary)]/90"
            >
              {busy ? "Checking..." : "Confirm and turn on"}
            </Button>
          </form>
        )}

        {step === "recovery" && (
          <div className="space-y-4">
            <p className="text-xs text-[var(--hm-ink-body)]">
              Save these recovery codes somewhere safe, such as a password manager. Each works
              once if you lose your phone. They will not be shown again.
            </p>
            <ul
              data-testid="mfa-recovery-codes"
              className="grid grid-cols-2 gap-2 rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-3 font-mono text-sm text-[var(--hm-ink-body)]"
            >
              {recoveryCodes.map((rc) => (
                <li key={rc} className="text-center">
                  {rc}
                </li>
              ))}
            </ul>
            <label className="flex items-start gap-2 text-xs text-[var(--hm-ink-body)]">
              <input
                type="checkbox"
                checked={saved}
                onChange={(e) => setSaved(e.target.checked)}
                className="mt-0.5"
              />
              I have saved my recovery codes.
            </label>
            <Button
              type="button"
              onClick={finish}
              disabled={busy || !saved}
              className="w-full bg-[var(--hm-primary)] text-white hover:bg-[var(--hm-primary)]/90"
            >
              Continue
            </Button>
          </div>
        )}

        {step !== "recovery" && (
          <div className="text-center pt-4 space-y-2">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="block w-full text-xs text-[var(--hm-ink-muted)] hover:underline"
              >
                I already have an authenticator set up
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              className="text-xs text-[var(--hm-ink-muted)] hover:text-[var(--hm-danger-fg)] hover:underline"
            >
              Cancel and sign out
            </button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
