"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock, Mail, MapPin, Phone, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { bffClient } from "@/lib/bff-client";
import { BUSINESS_PLACEHOLDER } from "@/lib/mock-data/public-content";
import { ENQUIRY_CATEGORIES } from "@/lib/mock-data/prototype-data";
import {
  type ContactEnquiryFormData,
  type FormFieldErrors,
  enquiryReference,
  publicSubmitErrorMessage,
  validateContactEnquiry,
} from "@/lib/validation/public-forms";

const INITIAL_CONTACT: ContactEnquiryFormData = {
  fullName: "",
  email: "",
  phone: "",
  category: "",
  preferredContact: "email",
  message: "",
  consentToContact: false,
};

export function ContactEnquirySection() {
  const [formData, setFormData] =
    useState<ContactEnquiryFormData>(INITIAL_CONTACT);
  const [errors, setErrors] =
    useState<FormFieldErrors<ContactEnquiryFormData>>({});
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  function updateField<K extends keyof ContactEnquiryFormData>(
    key: K,
    value: ContactEnquiryFormData[K]
  ) {
    setFormData((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const validationErrors = validateContactEnquiry(formData);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }
    setErrors({});
    setSubmitError(null);
    setSubmitting(true);
    const res = await bffClient.submitPublicEnquiry({
      full_name: formData.fullName.trim(),
      email: formData.email.trim(),
      phone: formData.phone.trim() || null,
      preferred_contact_method: formData.preferredContact === "phone" ? "PHONE" : "EMAIL",
      category: formData.category,
      message: formData.message.trim(),
      source_page: "/contact",
      consent_accepted: formData.consentToContact,
    });
    setSubmitting(false);
    if (res.error || !res.data) {
      setSubmitError(publicSubmitErrorMessage(res.error?.status_code));
      return;
    }
    setSubmittedRef(enquiryReference(res.data.id));
  }

  return (
    <section className="py-10 sm:py-14">
      <Container>
        <div className="mb-8 max-w-3xl">
          <Badge variant="placeholder">
            Local Environment · Synthetic Data Only
          </Badge>
          <h1 className="mt-3 font-editorial text-3xl font-semibold text-[var(--hm-primary)] sm:text-4xl">
            Contact &amp; General Enquiry
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[var(--hm-ink-body)] sm:text-base">
            Send a general consultation enquiry. Per security policy (ADR-016
            &amp; PRD §5), public enquiry forms never collect passport numbers or
            document uploads.
          </p>
        </div>

        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <Card className="bg-white">
              <CardHeader className="border-b border-[var(--hm-border-subtle)]">
                <CardTitle className="text-xl">General Enquiry Form</CardTitle>
              </CardHeader>
              <CardContent className="p-6 sm:p-8">
                {submittedRef ? (
                  <div className="space-y-4">
                    <div className="flex items-start gap-3">
                      <CheckCircle2
                        className="mt-0.5 h-7 w-7 shrink-0 text-[var(--hm-success-fg)]"
                        aria-hidden="true"
                      />
                      <div>
                        <h2 className="font-editorial text-xl font-semibold text-[var(--hm-primary)]">
                          Enquiry received ({submittedRef})
                        </h2>
                        <p className="mt-1.5 text-sm text-[var(--hm-ink-body)]">
                          Thank you. A member of our team will review your enquiry and
                          contact you using your preferred method. Please keep this
                          reference for your records.
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setFormData(INITIAL_CONTACT);
                        setSubmittedRef(null);
                      }}
                    >
                      Send another enquiry
                    </Button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} noValidate className="space-y-5">
                    {submitError && (
                      <p
                        role="alert"
                        className="rounded-lg border border-[var(--hm-danger-border)] bg-[var(--hm-danger-bg)] p-3 text-sm text-[var(--hm-danger-fg)]"
                      >
                        {submitError}
                      </p>
                    )}
                    <div className="rounded-lg border border-[var(--hm-gold-soft)] bg-[var(--hm-gold-tint)]/50 p-3.5 text-xs text-[var(--hm-primary)]">
                      <div className="flex items-start gap-2">
                        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          <strong>Security Boundary (ADR-016):</strong> Do not
                          include passport numbers or attach files here.
                          Document uploads occur inside the authenticated portal.
                        </span>
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="contactFullName"
                          className="block text-xs font-semibold text-[var(--hm-primary)]"
                        >
                          Full Name *
                        </label>
                        <input
                          id="contactFullName"
                          type="text"
                          value={formData.fullName}
                          onChange={(e) =>
                            updateField("fullName", e.target.value)
                          }
                          aria-invalid={Boolean(errors.fullName)}
                          placeholder="Fictional name (e.g., Ali Raza)"
                          className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                        />
                        {errors.fullName && (
                          <p role="alert" className="mt-1 text-xs text-[var(--hm-danger-fg)]">
                            {errors.fullName}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="contactEmail"
                          className="block text-xs font-semibold text-[var(--hm-primary)]"
                        >
                          Email Address *
                        </label>
                        <input
                          id="contactEmail"
                          type="email"
                          value={formData.email}
                          onChange={(e) => updateField("email", e.target.value)}
                          aria-invalid={Boolean(errors.email)}
                          placeholder="demo@example.invalid"
                          className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                        />
                        {errors.email && (
                          <p role="alert" className="mt-1 text-xs text-[var(--hm-danger-fg)]">
                            {errors.email}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="contactPhone"
                          className="block text-xs font-semibold text-[var(--hm-primary)]"
                        >
                          Phone Number (Optional)
                        </label>
                        <input
                          id="contactPhone"
                          type="tel"
                          value={formData.phone}
                          onChange={(e) => updateField("phone", e.target.value)}
                          aria-invalid={Boolean(errors.phone)}
                          placeholder="+61 400 000 000"
                          className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                        />
                        {errors.phone && (
                          <p role="alert" className="mt-1 text-xs text-[var(--hm-danger-fg)]">
                            {errors.phone}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="contactCategory"
                          className="block text-xs font-semibold text-[var(--hm-primary)]"
                        >
                          Enquiry Category *
                        </label>
                        <select
                          id="contactCategory"
                          value={formData.category}
                          onChange={(e) =>
                            updateField("category", e.target.value)
                          }
                          aria-invalid={Boolean(errors.category)}
                          className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] bg-white px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                        >
                          <option value="">Select category</option>
                          {ENQUIRY_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        {errors.category && (
                          <p role="alert" className="mt-1 text-xs text-[var(--hm-danger-fg)]">
                            {errors.category}
                          </p>
                        )}
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-semibold text-[var(--hm-primary)]">
                        Preferred Contact Method
                      </span>
                      <div className="mt-2 flex gap-4">
                        {(["email", "phone"] as const).map((method) => (
                          <label
                            key={method}
                            className="inline-flex items-center gap-2 text-sm text-[var(--hm-ink-body)]"
                          >
                            <input
                              type="radio"
                              name="contactPreferredMethod"
                              checked={formData.preferredContact === method}
                              onChange={() =>
                                updateField("preferredContact", method)
                              }
                            />
                            <span className="capitalize">{method}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="contactMessage"
                        className="block text-xs font-semibold text-[var(--hm-primary)]"
                      >
                        Enquiry Message *
                      </label>
                      <textarea
                        id="contactMessage"
                        rows={4}
                        value={formData.message}
                        onChange={(e) => updateField("message", e.target.value)}
                        aria-invalid={Boolean(errors.message)}
                        placeholder="Describe your general question (min 15 characters; no passport numbers)."
                        className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                      />
                      {errors.message && (
                        <p role="alert" className="mt-1 text-xs text-[var(--hm-danger-fg)]">
                          {errors.message}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="flex items-start gap-2.5 text-sm text-[var(--hm-ink-body)]">
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={formData.consentToContact}
                          onChange={(e) =>
                            updateField("consentToContact", e.target.checked)
                          }
                        />
                        <span>
                          I acknowledge the{" "}
                          <Link href="/privacy" className="underline">
                            Privacy Policy (Unverified Draft)
                          </Link>{" "}
                          and consent to being contacted about this enquiry.
                        </span>
                      </label>
                      {errors.consentToContact && (
                        <p role="alert" className="mt-1 text-xs text-[var(--hm-danger-fg)]">
                          {errors.consentToContact}
                        </p>
                      )}
                    </div>

                    <Button type="submit" variant="primary" size="lg" disabled={submitting}>
                      {submitting ? "Sending…" : "Send enquiry"}
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-5">
            <Card className="bg-[var(--hm-bg-subtle)]">
              <CardHeader>
                <Badge variant="placeholder" className="w-fit">
                  Unverified Office Placeholders
                </Badge>
                <CardTitle className="mt-2 text-xl">
                  Practice Contact Details
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm text-[var(--hm-ink-body)]">
                <div className="flex items-start gap-3">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                  <span>{BUSINESS_PLACEHOLDER.officeAddress}</span>
                </div>
                <div className="flex items-start gap-3">
                  <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                  <span>{BUSINESS_PLACEHOLDER.phone}</span>
                </div>
                <div className="flex items-start gap-3">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                  <span>{BUSINESS_PLACEHOLDER.email}</span>
                </div>
                <div className="flex items-start gap-3">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                  <span>{BUSINESS_PLACEHOLDER.officeHours}</span>
                </div>
                <p className="border-t border-[var(--hm-border-subtle)] pt-4 text-xs text-[var(--hm-ink-muted)]">
                  Looking for structured pathway intake? Try the{" "}
                  <Link href="/smart-assessment" className="font-semibold text-[var(--hm-primary)] underline">
                    Smart Assessment
                  </Link>
                  .
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </Container>
    </section>
  );
}
