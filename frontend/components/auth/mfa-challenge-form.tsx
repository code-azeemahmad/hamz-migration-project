"use client";

import { useState } from "react";
import { KeyRound, ShieldAlert } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function MfaChallengeForm({
  onSuccess,
  onSetUpAuthenticator,
}: {
  onSuccess?: () => void;
  /** Offered for a first sign-in after a page reload, when the login response is gone. */
  onSetUpAuthenticator?: () => void;
}) {
  const { verifyMfa, logout } = useAuth();
  const [code, setCode] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);

    const res = await verifyMfa(code.trim());
    setIsSubmitting(false);

    if (!res.success) {
      setErrorMsg(res.error?.detail || "Invalid verification code. Please check your authenticator app or recovery code.");
      return;
    }

    if (onSuccess) {
      onSuccess();
    }
  };

  return (
    <Card className="w-full max-w-md mx-auto bg-white shadow-md border border-[var(--hm-border-subtle)]">
      <CardHeader className="space-y-1 text-center pb-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--hm-gold-soft)]/20 text-[var(--hm-gold-deep)]">
          <KeyRound className="h-6 w-6" />
        </div>
        <CardTitle as="h1" className="font-serif text-2xl font-bold text-[var(--hm-primary)]">
          Two-Factor Authentication
        </CardTitle>
        <p className="text-xs text-[var(--hm-ink-muted)]">
          Staff and admin access requires second-factor verification. Enter the 6-digit code from your authenticator app or an 8-character recovery code.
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

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="mfa-code"
              className="block text-xs font-semibold text-[var(--hm-ink-body)] uppercase tracking-wider mb-1"
            >
              Verification or Recovery Code
            </label>
            <input
              id="mfa-code"
              type="text"
              required
              autoFocus
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456 or recovery code"
              className="w-full text-center tracking-widest font-mono text-lg rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] py-2.5 px-3 text-[var(--hm-ink-body)] focus:border-[var(--hm-primary)]"
            />
          </div>

          <Button
            type="submit"
            disabled={isSubmitting || !code.trim()}
            className="w-full bg-[var(--hm-primary)] text-white hover:bg-[var(--hm-primary)]/90"
          >
            {isSubmitting ? "Verifying..." : "Verify Identity"}
          </Button>

          <div className="text-center pt-2 space-y-2">
            {onSetUpAuthenticator && (
              <button
                type="button"
                onClick={onSetUpAuthenticator}
                className="block w-full text-xs text-[var(--hm-gold-deep)] hover:underline"
              >
                First sign-in? Set up your authenticator app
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
        </form>
      </CardContent>
    </Card>
  );
}
