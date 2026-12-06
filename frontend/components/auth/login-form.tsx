"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Lock, Mail, ShieldAlert } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { MfaChallengeForm } from "@/components/auth/mfa-challenge-form";
import { MfaEnrollmentForm } from "@/components/auth/mfa-enrollment-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getSafeRedirectPath } from "@/lib/utilities/safe-redirect";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // WP14B SEC-03: never navigate to an unvalidated, attacker-controlled redirect target.
  const rawRedirect = searchParams.get("redirect");
  const { login, pendingMfa } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showMfa, setShowMfa] = useState(pendingMfa);
  // First staff sign-in: no authenticator yet, so set one up instead of the code prompt.
  const [enrolMfa, setEnrolMfa] = useState(false);

  const afterMfa = () => {
    router.push(getSafeRedirectPath(rawRedirect, "/admin/dashboard"));
  };

  if (enrolMfa) {
    return <MfaEnrollmentForm onSuccess={afterMfa} onCancel={() => setEnrolMfa(false)} />;
  }

  if (showMfa || pendingMfa) {
    return (
      <MfaChallengeForm onSuccess={afterMfa} onSetUpAuthenticator={() => setEnrolMfa(true)} />
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);

    const res = await login({ email, password });
    setIsSubmitting(false);

    if (!res.success) {
      if (res.error?.error === "ACCOUNT_LOCKED") {
        setErrorMsg("This account is temporarily locked due to repeated failed login attempts. Please try again later or reset your password.");
      } else {
        setErrorMsg(res.error?.detail || "Invalid email or password.");
      }
      return;
    }

    if (res.mfaRequired) {
      setShowMfa(true);
      setEnrolMfa(res.mfaEnrollmentRequired === true);
      return;
    }

    router.push(getSafeRedirectPath(rawRedirect, "/portal/dashboard"));
  };

  return (
    <Card className="w-full max-w-md mx-auto bg-white shadow-md border border-[var(--hm-border-subtle)]">
      <CardHeader className="space-y-1 text-center pb-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--hm-primary)]/10 text-[var(--hm-primary)]">
          <Lock className="h-6 w-6" />
        </div>
        <CardTitle as="h1" className="font-serif text-2xl font-bold text-[var(--hm-primary)]">
          Sign In
        </CardTitle>
        <p className="text-xs text-[var(--hm-ink-muted)]">
          Access your HAMZ Migration Applicant Portal or Staff Console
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
              htmlFor="login-email"
              className="block text-xs font-semibold text-[var(--hm-ink-body)] uppercase tracking-wider mb-1"
            >
              Email Address
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 h-4 w-4 text-[var(--hm-ink-muted)]" />
              <input
                id="login-email"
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

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold text-[var(--hm-ink-body)] uppercase tracking-wider"
              >
                Password
              </label>
              <Link
                href="/forgot-password"
                className="text-xs text-[var(--hm-gold-deep)] hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock className="absolute left-3 top-2.5 h-4 w-4 text-[var(--hm-ink-muted)]" />
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] py-2 pl-9 pr-3 text-sm text-[var(--hm-ink-body)] focus:border-[var(--hm-primary)]"
              />
            </div>
          </div>

          <Button
            type="submit"
            disabled={isSubmitting}
            className="w-full bg-[var(--hm-primary)] text-white hover:bg-[var(--hm-primary)]/90"
          >
            {isSubmitting ? "Signing in..." : "Sign In"}
          </Button>

          <div className="text-center text-xs text-[var(--hm-ink-muted)] pt-2 border-t border-[var(--hm-border-subtle)]">
            New applicant?{" "}
            <Link
              href="/register"
              className="font-medium text-[var(--hm-gold-deep)] hover:underline"
            >
              Create an account
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
