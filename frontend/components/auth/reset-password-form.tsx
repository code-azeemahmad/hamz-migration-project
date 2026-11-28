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
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--hm-navy)]/10 text-[var(--hm-navy)]">
          <Lock className="h-6 w-6" />
        </div>
        <CardTitle className="font-serif text-2xl font-bold text-[var(--hm-navy)]">
          Set New Password
        </CardTitle>
        <p className="text-xs text-[var(--hm-ink-muted)]">
          Choose a secure password of at least 12 characters
        </p>
      </CardHeader>
      <CardContent>
        {isSuccess ? (
          <div className="text-center space-y-4 py-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-emerald-800">
              Password Reset Successfully!
            </p>
            <p className="text-xs text-[var(--hm-ink-muted)]">
              Your password has been updated and any temporary lockouts have been cleared.
            </p>
            <div className="pt-2">
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-md bg-[var(--hm-navy)] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[var(--hm-navy)]/90"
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
                className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800"
              >
                <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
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
                className="w-full rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] py-2 px-3 text-sm font-mono text-[var(--hm-ink-body)] focus:border-[var(--hm-gold)] focus:outline-none focus:ring-1 focus:ring-[var(--hm-gold)]"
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
                  className="w-full rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] py-2 pl-9 pr-3 text-sm text-[var(--hm-ink-body)] focus:border-[var(--hm-gold)] focus:outline-none focus:ring-1 focus:ring-[var(--hm-gold)]"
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
                  className="w-full rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] py-2 pl-9 pr-3 text-sm text-[var(--hm-ink-body)] focus:border-[var(--hm-gold)] focus:outline-none focus:ring-1 focus:ring-[var(--hm-gold)]"
                />
              </div>
            </div>

            <Button
              type="submit"
              disabled={isSubmitting || !token.trim() || !newPassword}
              className="w-full bg-[var(--hm-navy)] text-white hover:bg-[var(--hm-navy)]/90"
            >
              {isSubmitting ? "Resetting Password..." : "Update Password"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
