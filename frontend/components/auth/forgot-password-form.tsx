"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, KeyRound, Mail, ShieldAlert } from "lucide-react";
import { bffClient } from "@/lib/bff-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);

    const { error } = await bffClient.requestPasswordReset(email.trim().toLowerCase());
    setIsSubmitting(false);

    if (error) {
      setErrorMsg(error.detail || "Unable to process password reset request.");
      return;
    }

    // Always display anti-enumeration message
    setIsSubmitted(true);
  };

  return (
    <Card className="w-full max-w-md mx-auto bg-white shadow-md border border-[var(--hm-border-subtle)]">
      <CardHeader className="space-y-1 text-center pb-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--hm-primary)]/10 text-[var(--hm-primary)]">
          <KeyRound className="h-6 w-6" />
        </div>
        <CardTitle as="h1" className="font-serif text-2xl font-bold text-[var(--hm-primary)]">
          Reset Password
        </CardTitle>
        <p className="text-xs text-[var(--hm-ink-muted)]">
          Enter your registered email address to receive password reset instructions
        </p>
      </CardHeader>
      <CardContent>
        {isSubmitted ? (
          <div className="text-center space-y-4 py-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--hm-success-bg)] text-[var(--hm-success-fg)]">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-[var(--hm-primary)]">
              Instructions Dispatched
            </p>
            <p className="text-xs text-[var(--hm-ink-muted)] leading-relaxed">
              If an account with that email exists in our system, a password reset link has been sent.
            </p>
            <div className="pt-2">
              <Link
                href="/login"
                className="text-xs font-semibold text-[var(--hm-gold-deep)] hover:underline"
              >
                Return to Sign In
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
                htmlFor="reset-email"
                className="block text-xs font-semibold text-[var(--hm-ink-body)] uppercase tracking-wider mb-1"
              >
                Registered Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-2.5 h-4 w-4 text-[var(--hm-ink-muted)]" />
                <input
                  id="reset-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="applicant@example.com"
                  className="w-full rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] py-2 pl-9 pr-3 text-sm text-[var(--hm-ink-body)] focus:border-[var(--hm-primary)]"
                />
              </div>
            </div>

            <Button
              type="submit"
              disabled={isSubmitting || !email.trim()}
              className="w-full bg-[var(--hm-primary)] text-white hover:bg-[var(--hm-primary)]/90"
            >
              {isSubmitting ? "Sending..." : "Send Reset Link"}
            </Button>

            <div className="text-center pt-2">
              <Link
                href="/login"
                className="text-xs text-[var(--hm-ink-muted)] hover:underline"
              >
                Back to Sign In
              </Link>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
