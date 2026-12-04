"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Lock, ShieldAlert } from "lucide-react";
import { bffClient } from "@/lib/bff-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get("token") || "";

  const [token, setToken] = useState(tokenParam);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (newPassword !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    if (newPassword.length < 12) {
      setErrorMsg("Password must be at least 12 characters.");
      return;
    }

    setIsSubmitting(true);
    const { data, error } = await bffClient.confirmPasswordReset({
      token: token.trim(),
      new_password: newPassword,
    });
    setIsSubmitting(false);

    if (error || !data) {
      setErrorMsg(error?.detail || "Password reset failed. The token may be expired or invalid.");
      return;
    }

    setIsSuccess(true);
  };

  return (
    <Card className="w-full max-w-md mx-auto bg-white shadow-md border border-[var(--hm-border-subtle)]">
      <CardHeader className="space-y-1 text-center pb-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--hm-primary)]/10 text-[var(--hm-primary)]">
          <Lock className="h-6 w-6" />
        </div>
        <CardTitle as="h1" className="font-serif text-2xl font-bold text-[var(--hm-primary)]">
          Set New Password
        </CardTitle>
        <p className="text-xs text-[var(--hm-ink-muted)]">
          Choose a secure password of at least 12 characters
        </p>
      </CardHeader>
      <CardContent>
        {isSuccess ? (
          <div className="text-center space-y-4 py-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--hm-success-bg)] text-[var(--hm-success-fg)]">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-[var(--hm-success-fg)]">
              Password Reset Successfully!
            </p>
            <p className="text-xs text-[var(--hm-ink-muted)]">
              Your password has been updated and any temporary lockouts have been cleared.
            </p>
            <div className="pt-2">
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-md bg-[var(--hm-primary)] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[var(--hm-primary)]/90"
              >
                Sign In
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-md border border-[var(--hm-danger-border)] bg-[var(--hm-danger-bg)] p-3 text-xs text-[var(--hm-danger-fg)]"
              >
                <ShieldAlert className="h-4 w-4 shrink-0 text-[var(--hm-danger-fg)] mt-0.5" />
                <div>{errorMsg}</div>
              </div>
            )}

            <div>
              <label
                htmlFor="reset-token"
                className="block text-xs font-semibold text-[var(--hm-ink-body)] uppercase tracking-wider mb-1"
              >
                Reset Token
              </label>
              <input
                id="reset-token"
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Single-use reset token"
                className="w-full rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] py-2 px-3 text-sm font-mono text-[var(--hm-ink-body)] focus:border-[var(--hm-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="new-password"
                className="block text-xs font-semibold text-[var(--hm-ink-body)] uppercase tracking-wider mb-1"
              >
                New Password (min 12 chars)
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-[var(--hm-ink-muted)]" />
                <input
                  id="new-password"
                  type="password"
                  required
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] py-2 pl-9 pr-3 text-sm text-[var(--hm-ink-body)] focus:border-[var(--hm-primary)]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="confirm-new-password"
                className="block text-xs font-semibold text-[var(--hm-ink-body)] uppercase tracking-wider mb-1"
              >
                Confirm New Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-[var(--hm-ink-muted)]" />
                <input
                  id="confirm-new-password"
                  type="password"
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] py-2 pl-9 pr-3 text-sm text-[var(--hm-ink-body)] focus:border-[var(--hm-primary)]"
                />
              </div>
            </div>

            <Button
              type="submit"
              disabled={isSubmitting || !token.trim() || !newPassword}
              className="w-full bg-[var(--hm-primary)] text-white hover:bg-[var(--hm-primary)]/90"
            >
              {isSubmitting ? "Resetting Password..." : "Update Password"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
