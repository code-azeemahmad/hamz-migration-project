"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock, Mail, MapPin, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ChoiceGroup } from "@/components/ui/choice";
import { Container } from "@/components/ui/container";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { HoneypotField, useBotTrap } from "@/components/public/bot-trap";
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

// Field order, used to move focus to the first field with a problem.
const FIELD_IDS: Array<[keyof ContactEnquiryFormData, string]> = [
  ["fullName", "contactFullName"],
  ["email", "contactEmail"],
  ["phone", "contactPhone"],
  ["category", "contactCategory"],
  ["message", "contactMessage"],
  ["consentToContact", "contactConsent"],
];

export function ContactEnquirySection() {
  const botTrap = useBotTrap();
  const [formData, setFormData] =
    useState<ContactEnquiryFormData>(INITIAL_CONTACT);
  const [errors, setErrors] =
    useState<FormFieldErrors<ContactEnquiryFormData>>({});
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [focusErrors, setFocusErrors] = useState(0);
  const successHeading = useRef<HTMLHeadingElement>(null);

  // After a failed check, take the user to the first field that needs attention.
  useEffect(() => {
    if (!focusErrors) return;
    const first = FIELD_IDS.find(([key]) => errors[key]);
    if (first) document.getElementById(first[1])?.focus();
    // Only when a new check fails, not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusErrors]);

  useEffect(() => {
    if (submittedRef) successHeading.current?.focus();
  }, [submittedRef]);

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
      setFocusErrors((n) => n + 1);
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
      ...botTrap.payload(),
    });
    setSubmitting(false);
    if (res.error || !res.data) {
      setSubmitError(publicSubmitErrorMessage(res.error?.status_code));
      return;
    }
    setSubmittedRef(enquiryReference(res.data.id));
  }

  const errorCount = Object.keys(errors).length;
  const b = BUSINESS_PLACEHOLDER;

  return (
    <section className="py-10 sm:py-14">
      <Container>
        <div className="mb-8 max-w-3xl">
          <h1 className="font-editorial text-3xl font-semibold text-[var(--hm-primary)] sm:text-4xl">
            Contact us
          </h1>
          <p className="mt-3 text-lg leading-relaxed text-[var(--hm-ink-secondary)]">
            Ask a general question and we&apos;ll reply by email or phone. Please don&apos;t include
            passport numbers or other identity details; if you become a client, you share those in
            your private account.
          </p>
        </div>

        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <Card className="bg-white">
              <CardContent className="p-6 sm:p-8">
                {submittedRef ? (
                  <div className="space-y-4">
                    <div className="flex items-start gap-3">
                      <CheckCircle2
                        className="mt-0.5 h-7 w-7 shrink-0 text-[var(--hm-success-fg)]"
                        aria-hidden="true"
                      />
                      <div>
                        <h2
                          ref={successHeading}
                          tabIndex={-1}
                          className="font-editorial text-xl font-semibold text-[var(--hm-primary)]"
                        >
                          Enquiry received ({submittedRef})
                        </h2>
                        <p className="mt-1.5 text-base text-[var(--hm-ink-body)]">
                          Thank you. We&apos;ll read your message and contact you by your preferred
                          method. Keep this reference in case you need to follow up.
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
                  <form onSubmit={handleSubmit} noValidate className="relative space-y-5">
                    <HoneypotField id="contactWebsite" value={botTrap.website} onChange={botTrap.setWebsite} />
                    <h2 className="font-sans text-lg font-semibold text-[var(--hm-ink-body)]">Send an enquiry</h2>
                    <p className="text-sm text-[var(--hm-ink-muted)]">All fields are required unless marked optional.</p>
                    {submitError && (
                      <p
                        role="alert"
                        className="rounded-[var(--hm-radius-md)] border border-[var(--hm-danger-border)] bg-[var(--hm-danger-bg)] p-3 text-sm text-[var(--hm-danger-fg)]"
                      >
                        {submitError}
                      </p>
                    )}
                    {errorCount > 0 && (
                      <p
                        role="alert"
                        className="rounded-[var(--hm-radius-md)] border border-[var(--hm-danger-border)] bg-[var(--hm-danger-bg)] p-3 text-sm font-semibold text-[var(--hm-danger-fg)]"
                      >
                        {errorCount === 1
                          ? "Please fix 1 problem below."
                          : `Please fix ${errorCount} problems below.`}
                      </p>
                    )}

                    <div className="grid gap-5 sm:grid-cols-2">
                      <Field id="contactFullName" label="Full name" error={errors.fullName} required>
                        {(p) => (
                          <Input
                            {...p}
                            type="text"
                            autoComplete="name"
                            value={formData.fullName}
                            onChange={(e) => updateField("fullName", e.target.value)}
                          />
                        )}
                      </Field>
                      <Field id="contactEmail" label="Email address" error={errors.email} required>
                        {(p) => (
                          <Input
                            {...p}
                            type="email"
                            autoComplete="email"
                            value={formData.email}
                            onChange={(e) => updateField("email", e.target.value)}
                          />
                        )}
                      </Field>
                    </div>

                    <div className="grid gap-5 sm:grid-cols-2">
                      <Field
                        id="contactPhone"
                        label="Phone number"
                        optional
                        hint="Include the country code, e.g. +92 or +61."
                        error={errors.phone}
                      >
                        {(p) => (
                          <Input
                            {...p}
                            type="tel"
                            autoComplete="tel"
                            value={formData.phone}
                            onChange={(e) => updateField("phone", e.target.value)}
                          />
                        )}
                      </Field>
                      <Field id="contactCategory" label="Topic" error={errors.category} required>
                        {(p) => (
                          <Select
                            {...p}
                            value={formData.category}
                            onChange={(e) => updateField("category", e.target.value)}
                          >
                            <option value="">Choose a topic</option>
                            {ENQUIRY_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </Select>
                        )}
                      </Field>
                    </div>

                    <ChoiceGroup legend="How should we contact you?">
                      <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
                        {(
                          [
                            ["email", "Email"],
                            ["phone", "Phone"],
                          ] as const
                        ).map(([method, label]) => (
                          <label
                            key={method}
                            className="inline-flex min-h-11 items-center gap-2 text-base text-[var(--hm-ink-body)]"
                          >
                            <input
                              type="radio"
                              name="contactPreferredMethod"
                              className="h-4 w-4 accent-[var(--hm-primary)]"
                              checked={formData.preferredContact === method}
                              onChange={() => updateField("preferredContact", method)}
                            />
                            {label}
                          </label>
                        ))}
                      </div>
                    </ChoiceGroup>

                    <Field
                      id="contactMessage"
                      label="Your message"
                      hint="At least 15 characters. Please don't include passport numbers."
                      error={errors.message}
                      required
                    >
                      {(p) => (
                        <Textarea
                          {...p}
                          rows={5}
                          value={formData.message}
                          onChange={(e) => updateField("message", e.target.value)}
                        />
                      )}
                    </Field>

                    <div>
                      <label className="flex min-h-11 items-start gap-3 text-base text-[var(--hm-ink-body)]">
                        <input
                          id="contactConsent"
                          type="checkbox"
                          className="mt-1 h-4 w-4 shrink-0 accent-[var(--hm-primary)]"
                          checked={formData.consentToContact}
                          aria-invalid={errors.consentToContact ? true : undefined}
                          aria-describedby={errors.consentToContact ? "contactConsent-error" : undefined}
                          onChange={(e) => updateField("consentToContact", e.target.checked)}
                        />
                        <span>
                          I have read the{" "}
                          <Link href="/privacy" className="font-semibold text-[var(--hm-primary)] underline underline-offset-2">
                            privacy policy
                          </Link>{" "}
                          (draft) and agree to be contacted about this enquiry.
                        </span>
                      </label>
                      {errors.consentToContact && (
                        <p id="contactConsent-error" className="mt-1 text-sm font-semibold text-[var(--hm-danger-fg)]">
                          {errors.consentToContact}
                        </p>
                      )}
                    </div>

                    <Button type="submit" variant="primary" size="lg" loading={submitting}>
                      {submitting ? "Sending…" : "Send enquiry"}
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          </div>

          <aside aria-labelledby="contact-details-heading" className="lg:col-span-5">
            <Card className="bg-[var(--hm-bg-subtle)]">
              <CardContent className="space-y-4 p-6 text-base text-[var(--hm-ink-body)] sm:p-8">
                <h2 id="contact-details-heading" className="font-editorial text-xl font-semibold text-[var(--hm-primary)]">
                  Other ways to reach us
                </h2>
                <p className="flex items-start gap-3">
                  <MapPin className="mt-1 h-4 w-4 shrink-0 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                  <span>{b.officeAddress}</span>
                </p>
                <p className="flex items-start gap-3">
                  <Phone className="mt-1 h-4 w-4 shrink-0 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                  <a href={`tel:${b.phone.replace(/\s+/g, "")}`} className="font-medium text-[var(--hm-primary)] underline underline-offset-2">
                    {b.phone}
                  </a>
                </p>
                <p className="flex items-start gap-3">
                  <Mail className="mt-1 h-4 w-4 shrink-0 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                  <a href={`mailto:${b.email}`} className="font-medium text-[var(--hm-primary)] underline underline-offset-2">
                    {b.email}
                  </a>
                </p>
                <p className="flex items-start gap-3">
                  <Clock className="mt-1 h-4 w-4 shrink-0 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                  <span>{b.officeHours}</span>
                </p>
                <p className="border-t border-[var(--hm-border-subtle)] pt-4 text-sm">
                  Not sure which visa fits? Try the{" "}
                  <Link href="/smart-assessment" className="font-semibold text-[var(--hm-primary)] underline underline-offset-2">
                    visa assessment
                  </Link>
                  .
                </p>
              </CardContent>
            </Card>
          </aside>
        </div>
      </Container>
    </section>
  );
}
