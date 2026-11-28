"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Lock, Mail, Phone, ShieldAlert, User } from "lucide-react";
import { bffClient } from "@/lib/bff-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function RegisterForm() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [consentPrivacy, setConsentPrivacy] = useState(false);
  const [consentTerms, setConsentTerms] = useState(false);
  const [consentElectronic, setConsentElectronic] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    if (password.length < 12) {
      setErrorMsg("Password must be at least 12 characters.");
      return;
    }

    if (!consentPrivacy || !consentTerms || !consentElectronic) {
      setErrorMsg("Please accept all required consents to register an applicant account.");
      return;
    }

    setIsSubmitting(true);
    const { data, error } = await bffClient.register({
      full_name: fullName.trim(),
      email: email.trim().toLowerCase(),
      password,
      consent_accepted: true,
      preferred_timezone: "Australia/Melbourne",
    });
    setIsSubmitting(false);

    if (error || !data) {
      setErrorMsg(error?.detail || "Registration failed. Please check your details.");
      return;
    }

    setRegisteredEmail(email);
    setIsSuccess(true);
  };

  if (isSuccess) {
    return (
      <Card className="w-full max-w-lg mx-auto bg-white shadow-md border border-[var(--hm-border-subtle)]">
        <CardContent className="pt-6 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h2 className="font-serif text-2xl font-bold text-[var(--hm-navy)]">
            Registration Submitted
          </h2>
          <p className="text-sm text-[var(--hm-ink-body)] leading-relaxed">
            Your applicant account for <strong>{registeredEmail}</strong> has been registered.
            A single-use email verification link has been dispatched to your email address.
          </p>
          <div className="rounded-md bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 text-left">
            <strong>Local Development Mode:</strong> Live external email delivery is not configured ($0 cloud budget). In tests or local verification, inspect the local mock outbox or activate the account via the verification token.
          </div>
          <div className="pt-4">
            <Link
              href="/login"
              className="inline-flex items-center justify-center rounded-md bg-[var(--hm-navy)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[var(--hm-navy)]/90"
            >
              Go to Sign In
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-lg mx-auto bg-white shadow-md border border-[var(--hm-border-subtle)]">
      <CardHeader className="space-y-1 text-center pb-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--hm-navy)]/10 text-[var(--hm-navy)]">
          <User className="h-6 w-6" />
        </div>
        <CardTitle className="font-serif text-2xl font-bold text-[var(--hm-navy)]">
          Applicant Registration
        </CardTitle>
        <p className="text-xs text-[var(--hm-ink-muted)]">
          Create an applicant account to securely track migration cases and consultation bookings
        </p>
      </CardHeader>
      <CardContent>
        {errorMsg && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800"
          >
            <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
            <div>{errorMsg}</div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label
              htmlFor="reg-name"
              className="block text-xs font-semibold text-[var(--hm-ink-body)] uppercase tracking-wider mb-1"
            >
              Full Legal Name *
            </label>
            <div className="relative">
              <User className="absolute left-3 top-2.5 h-4 w-4 text-[var(--hm-ink-muted)]" />
              <input
                id="reg-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Jane Citizen"
                className="w-full rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] py-2 pl-9 pr-3 text-sm text-[var(--hm-ink-body)] focus:border-[var(--hm-gold)] focus:outline-none focus:ring-1 focus:ring-[var(--hm-gold)]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="reg-email"
              className="block text-xs font-semibold text-[var(--hm-ink-body)] uppercase tracking-wider mb-1"
            >
              Email Address *
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 h-4 w-4 text-[var(--hm-ink-muted)]" />
              <input
                id="reg-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="applicant@example.com"
                className="w-full rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] py-2 pl-9 pr-3 text-sm text-[var(--hm-ink-body)] focus:border-[var(--hm-gold)] focus:outline-none focus:ring-1 focus:ring-[var(--hm-gold)]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="reg-phone"
              className="block text-xs font-semibold text-[var(--hm-ink-body)] uppercase tracking-wider mb-1"
            >
              Phone Number (Optional)
            </label>
            <div className="relative">
              <Phone className="absolute left-3 top-2.5 h-4 w-4 text-[var(--hm-ink-muted)]" />
              <input
                id="reg-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+61 400 000 000"
                className="w-full rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] py-2 pl-9 pr-3 text-sm text-[var(--hm-ink-body)] focus:border-[var(--hm-gold)] focus:outline-none focus:ring-1 focus:ring-[var(--hm-gold)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="reg-password"
                className="block text-xs font-semibold text-[var(--hm-ink-body)] uppercase tracking-wider mb-1"
              >
                Password (min 12 chars) *
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-[var(--hm-ink-muted)]" />
                <input
                  id="reg-password"
                  type="password"
                  required
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] py-2 pl-9 pr-3 text-sm text-[var(--hm-ink-body)] focus:border-[var(--hm-gold)] focus:outline-none focus:ring-1 focus:ring-[var(--hm-gold)]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="reg-confirm-password"
                className="block text-xs font-semibold text-[var(--hm-ink-body)] uppercase tracking-wider mb-1"
              >
                Confirm Password *
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-[var(--hm-ink-muted)]" />
                <input
                  id="reg-confirm-password"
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
          </div>

          {/* Consent Checkboxes */}
          <div className="space-y-2 pt-2 border-t border-[var(--hm-border-subtle)]">
            <label className="flex items-start gap-2 text-xs text-[var(--hm-ink-body)] cursor-pointer">
              <input
                type="checkbox"
                required
                checked={consentPrivacy}
                onChange={(e) => setConsentPrivacy(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-[var(--hm-gold)] focus:ring-[var(--hm-gold)]"
              />
              <span>
                I have read and consent to the{" "}
                <Link href="/privacy" target="_blank" className="text-[var(--hm-gold-deep)] underline">
                  Privacy Policy
                </Link>
                .
              </span>
            </label>

            <label className="flex items-start gap-2 text-xs text-[var(--hm-ink-body)] cursor-pointer">
              <input
                type="checkbox"
                required
                checked={consentTerms}
                onChange={(e) => setConsentTerms(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-[var(--hm-gold)] focus:ring-[var(--hm-gold)]"
              />
              <span>
                I agree to the{" "}
                <Link href="/terms" target="_blank" className="text-[var(--hm-gold-deep)] underline">
                  Terms of Service
                </Link>
                .
              </span>
            </label>

            <label className="flex items-start gap-2 text-xs text-[var(--hm-ink-body)] cursor-pointer">
              <input
                type="checkbox"
                required
                checked={consentElectronic}
                onChange={(e) => setConsentElectronic(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-[var(--hm-gold)] focus:ring-[var(--hm-gold)]"
              />
              <span>
                I consent to receiving electronic communications regarding my visa enquiry and account.
              </span>
            </label>
          </div>

          <Button
            type="submit"
            disabled={isSubmitting}
            className="w-full bg-[var(--hm-navy)] text-white hover:bg-[var(--hm-navy)]/90 pt-2"
          >
            {isSubmitting ? "Creating Account..." : "Register Applicant Account"}
          </Button>

          <div className="text-center text-xs text-[var(--hm-ink-muted)] pt-2 border-t border-[var(--hm-border-subtle)]">
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-medium text-[var(--hm-gold-deep)] hover:underline"
            >
              Sign in
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
