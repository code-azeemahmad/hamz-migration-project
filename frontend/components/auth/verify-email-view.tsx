"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, ShieldAlert, Sparkles } from "lucide-react";
import { bffClient } from "@/lib/bff-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function VerifyEmailView() {
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get("token") || "";

  const [token, setToken] = useState(tokenParam);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleVerify = async (tokenToUse: string) => {
    if (!tokenToUse.trim()) return;
    setIsVerifying(true);
    setErrorMsg(null);

    const { data, error } = await bffClient.verifyEmail(tokenToUse.trim());
    setIsVerifying(false);

    if (error || !data) {
      setErrorMsg(error?.detail || "Email verification failed or token has expired.");
      return;
    }

    setIsSuccess(true);
  };

  useEffect(() => {
    if (!tokenParam) return;
    let mounted = true;
    void bffClient.verifyEmail(tokenParam.trim()).then(({ data, error }) => {
      if (!mounted) return;
      if (error || !data) {
        setErrorMsg(error?.detail || "Email verification failed or token has expired.");
      } else {
        setIsSuccess(true);
      }
      setIsVerifying(false);
    });
    return () => {
      mounted = false;
    };
  }, [tokenParam]);

  return (
    <Card className="w-full max-w-md mx-auto bg-white shadow-md border border-[var(--hm-border-subtle)]">
      <CardHeader className="space-y-1 text-center pb-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--hm-primary)]/10 text-[var(--hm-primary)]">
          <Sparkles className="h-6 w-6" />
        </div>
        <CardTitle as="h1" className="font-serif text-2xl font-bold text-[var(--hm-primary)]">
          Verify Email Address
        </CardTitle>
        <p className="text-xs text-[var(--hm-ink-muted)]">
          Confirm your email to activate your applicant portal account
        </p>
      </CardHeader>
      <CardContent>
        {isSuccess ? (
          <div className="text-center space-y-4 py-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--hm-success-bg)] text-[var(--hm-success-fg)]">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-[var(--hm-success-fg)]">
              Your email has been verified successfully!
            </p>
            <p className="text-xs text-[var(--hm-ink-muted)]">
              Your account is now ACTIVE. You can sign in to access your portal.
            </p>
            <div className="pt-2">
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-md bg-[var(--hm-primary)] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[var(--hm-primary)]/90"
              >
                Sign In Now
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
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
                htmlFor="verify-token"
                className="block text-xs font-semibold text-[var(--hm-ink-body)] uppercase tracking-wider mb-1"
              >
                Verification Token
              </label>
              <input
                id="verify-token"
                type="text"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste your single-use verification token"
                className="w-full rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] py-2 px-3 text-sm font-mono text-[var(--hm-ink-body)] focus:border-[var(--hm-primary)]"
              />
            </div>

            <Button
              type="button"
              disabled={isVerifying || !token.trim()}
              onClick={() => handleVerify(token)}
              className="w-full bg-[var(--hm-primary)] text-white hover:bg-[var(--hm-primary)]/90"
            >
              {isVerifying ? "Verifying..." : "Verify Token"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
