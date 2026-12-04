"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, ClipboardList, Info, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { bffClient } from "@/lib/bff-client";
import { ASSESSMENT_AREAS } from "@/lib/mock-data/prototype-data";
import {
  type FormFieldErrors,
  type SmartAssessmentFormData,
  enquiryReference,
  publicSubmitErrorMessage,
  validateAssessmentStep,
} from "@/lib/validation/public-forms";
import { cn } from "@/lib/utilities/cn";

const INITIAL_DATA: SmartAssessmentFormData = {
  areaOfInterest: "",
  locationStatus: "",
  occupationField: "",
  experienceYears: "",
  englishLevel: "",
  studyGoalLevel: "",
  hasOfferLetter: "",
  relationshipType: "",
  hasEmployerSponsor: "",
  decisionTimeline: "",
  additionalNotes: "",
  fullName: "",
  email: "",
  phone: "",
  preferredContact: "email",
  privacyAcknowledged: false,
  consentToContact: false,
};

/** Which guided answers belong to each pathway: only these are sent (data minimisation). */
const AREA_FIELDS: Record<string, Array<keyof SmartAssessmentFormData>> = {
  skilled: ["occupationField", "experienceYears"],
  employer_sponsored: ["occupationField", "experienceYears"],
  student: ["studyGoalLevel", "hasOfferLetter"],
  partner_family: ["relationshipType"],
  refusal_art: ["decisionTimeline"],
  visitor: [],
  other: [],
};

const ANSWER_KEYS: Partial<Record<keyof SmartAssessmentFormData, string>> = {
  occupationField: "occupation_field",
  experienceYears: "experience_years",
  englishLevel: "english_level",
  studyGoalLevel: "study_goal_level",
  hasOfferLetter: "has_offer_letter",
  relationshipType: "relationship_type",
  decisionTimeline: "decision_timeline",
  additionalNotes: "additional_notes",
};

export function buildAssessmentAnswers(data: SmartAssessmentFormData): Record<string, string> {
  const fields = [
    ...(AREA_FIELDS[data.areaOfInterest] ?? []),
    "englishLevel" as const,
    "additionalNotes" as const,
  ];
  const answers: Record<string, string> = {};
  for (const field of fields) {
    const key = ANSWER_KEYS[field];
    const value = data[field];
    if (key && typeof value === "string" && value.trim()) answers[key] = value.trim();
  }
  return answers;
}

const STEP_LABELS = [
  "Area of Interest",
  "Location",
  "Circumstances",
  "Contact Details",
  "Review & Consent",
];

export function SmartAssessmentWizard() {
  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState<SmartAssessmentFormData>(INITIAL_DATA);
  const [errors, setErrors] = useState<FormFieldErrors<SmartAssessmentFormData>>({});
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  function updateField<K extends keyof SmartAssessmentFormData>(
    key: K,
    value: SmartAssessmentFormData[K]
  ) {
    setFormData((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function handleNext() {
    const stepErrors = validateAssessmentStep(step, formData);
    if (Object.keys(stepErrors).length > 0) {
      setErrors(stepErrors);
      return;
    }
    setErrors({});
    setStep((s) => Math.min(5, s + 1));
  }

  function handleBack() {
    setErrors({});
    setStep((s) => Math.max(1, s - 1));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const stepErrors = validateAssessmentStep(5, formData);
    if (Object.keys(stepErrors).length > 0) {
      setErrors(stepErrors);
      return;
    }
    setErrors({});
    setSubmitError(null);
    setSubmitting(true);
    const res = await bffClient.submitPublicAssessment({
      full_name: formData.fullName.trim(),
      email: formData.email.trim(),
      phone: formData.phone.trim() || null,
      preferred_contact_method: formData.preferredContact === "phone" ? "PHONE" : "EMAIL",
      area_of_interest: formData.areaOfInterest,
      location_status: formData.locationStatus,
      answers: buildAssessmentAnswers(formData),
      source_page: "/smart-assessment",
      eligibility_disclaimer_acknowledged: formData.privacyAcknowledged,
      consent_accepted: formData.consentToContact,
    });
    setSubmitting(false);
    if (res.error || !res.data) {
      setSubmitError(publicSubmitErrorMessage(res.error?.status_code));
      return;
    }
    setSubmittedRef(enquiryReference(res.data.id));
  }

  function handleReset() {
    setFormData(INITIAL_DATA);
    setErrors({});
    setStep(1);
    setSubmittedRef(null);
    setSubmitError(null);
  }

  const selectedAreaLabel =
    ASSESSMENT_AREAS.find((a) => a.id === formData.areaOfInterest)?.label ??
    "Not selected";

  return (
    <section className="py-10 sm:py-14">
      <Container className="max-w-4xl">
        <div className="mb-8">
          <Badge variant="placeholder">
            Local Environment · Synthetic Data Only · Human Review
          </Badge>
          <h1 className="mt-3 font-editorial text-3xl font-semibold text-[var(--hm-primary)] sm:text-4xl">
            Smart Migration Assessment
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[var(--hm-ink-body)] sm:text-base">
            Complete this guided intake questionnaire to prepare an enquiry for
            professional consultation review. It does{" "}
            <strong>not</strong> calculate automated visa eligibility or
            constitute migration advice.
          </p>
        </div>

        {/* Stepper Progress */}
        <ol
          aria-label="Assessment steps"
          className="mb-8 grid grid-cols-2 gap-2 sm:grid-cols-5"
        >
          {STEP_LABELS.map((label, idx) => {
            const stepNum = idx + 1;
            const isActive = step === stepNum && !submittedRef;
            const isDone = step > stepNum || Boolean(submittedRef);
            return (
              <li
                key={label}
                className={cn(
                  "rounded-lg border px-3 py-2.5 text-xs transition-colors",
                  isActive
                    ? "border-[var(--hm-primary)] bg-[var(--hm-primary)] text-white"
                    : isDone
                    ? "border-[var(--hm-gold-soft)] bg-[var(--hm-gold-tint)] text-[var(--hm-primary)]"
                    : "border-[var(--hm-border-subtle)] bg-white text-[var(--hm-ink-muted)]"
                )}
              >
                <div className="font-semibold">Step {stepNum}</div>
                <div className="mt-0.5 truncate">{label}</div>
              </li>
            );
          })}
        </ol>

        {submittedRef ? (
          <Card className="border-[var(--hm-gold-soft)] bg-white">
            <CardContent className="p-6 sm:p-10">
              <div className="flex items-start gap-4">
                <CheckCircle2
                  className="mt-0.5 h-8 w-8 shrink-0 text-[var(--hm-success-fg)]"
                  aria-hidden="true"
                />
                <div>
                  <Badge variant="gold">Assessment received</Badge>
                  <h2 className="mt-3 font-editorial text-2xl font-semibold text-[var(--hm-primary)]">
                    Assessment submitted ({submittedRef})
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--hm-ink-body)]">
                    Thank you. Your answers have been sent to our team for
                    professional review. <strong>No automated visa eligibility
                    outcome has been made</strong>; we will contact you to
                    discuss your options.
                  </p>
                  <div className="mt-5 rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-4 text-xs text-[var(--hm-ink-body)] space-y-1">
                    <p>
                      <strong>Selected Pathway:</strong> {selectedAreaLabel}
                    </p>
                    <p>
                      <strong>Location:</strong>{" "}
                      {formData.locationStatus === "in_australia"
                        ? "Currently in Australia"
                        : "Outside Australia"}
                    </p>
                    <p>
                      <strong>Preferred Contact:</strong>{" "}
                      {formData.preferredContact.toUpperCase()}
                    </p>
                  </div>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <Link
                      href="/book-consultation"
                      className={buttonVariants({ variant: "primary", size: "md" })}
                    >
                      Book a consultation
                    </Link>
                    <Button variant="secondary" onClick={handleReset}>
                      Start a new assessment
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <Card className="bg-white">
              <CardHeader className="border-b border-[var(--hm-border-subtle)]">
                <CardTitle className="flex items-center gap-2 text-xl">
                  <ClipboardList
                    className="h-5 w-5 text-[var(--hm-gold-deep)]"
                    aria-hidden="true"
                  />
                  <span>
                    Step {step} of 5 — {STEP_LABELS[step - 1]}
                  </span>
                </CardTitle>
              </CardHeader>

              <CardContent className="p-6 sm:p-8">
                {/* Step 1: Area of Interest */}
                {step === 1 && (
                  <fieldset>
                    <legend className="text-sm font-medium text-[var(--hm-primary)]">
                      Which Australian migration area are you enquiring about?
                    </legend>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      {ASSESSMENT_AREAS.map((area) => {
                        const selected = formData.areaOfInterest === area.id;
                        return (
                          <button
                            key={area.id}
                            type="button"
                            onClick={() => updateField("areaOfInterest", area.id)}
                            aria-pressed={selected}
                            className={cn(
                              "rounded-lg border p-4 text-left transition-all",
                              selected
                                ? "border-[var(--hm-primary)] bg-[var(--hm-gold-tint)]/60 ring-1 ring-[var(--hm-primary)]"
                                : "border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] hover:border-[var(--hm-border-strong)]"
                            )}
                          >
                            <div className="text-sm font-semibold text-[var(--hm-primary)]">
                              {area.label}
                            </div>
                            <div className="mt-1 text-xs text-[var(--hm-ink-muted)]">
                              {area.hint}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    {errors.areaOfInterest && (
                      <p role="alert" className="mt-3 text-xs font-medium text-[var(--hm-danger-fg)]">
                        {errors.areaOfInterest}
                      </p>
                    )}
                  </fieldset>
                )}

                {/* Step 2: Current Situation */}
                {step === 2 && (
                  <fieldset>
                    <legend className="text-sm font-medium text-[var(--hm-primary)]">
                      Where are you currently located?
                    </legend>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      {[
                        {
                          id: "outside_australia" as const,
                          title: "Outside Australia",
                          desc: "Applying offshore (e.g., Pakistan, UAE, UK, or elsewhere).",
                        },
                        {
                          id: "in_australia" as const,
                          title: "Currently in Australia",
                          desc: "Holding an existing temporary, student, or bridging visa.",
                        },
                      ].map((loc) => {
                        const selected = formData.locationStatus === loc.id;
                        return (
                          <button
                            key={loc.id}
                            type="button"
                            onClick={() => updateField("locationStatus", loc.id)}
                            aria-pressed={selected}
                            className={cn(
                              "rounded-lg border p-5 text-left transition-all",
                              selected
                                ? "border-[var(--hm-primary)] bg-[var(--hm-gold-tint)]/60 ring-1 ring-[var(--hm-primary)]"
                                : "border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] hover:border-[var(--hm-border-strong)]"
                            )}
                          >
                            <div className="text-sm font-semibold text-[var(--hm-primary)]">
                              {loc.title}
                            </div>
                            <div className="mt-1 text-xs text-[var(--hm-ink-muted)]">
                              {loc.desc}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    {errors.locationStatus && (
                      <p role="alert" className="mt-3 text-xs font-medium text-[var(--hm-danger-fg)]">
                        {errors.locationStatus}
                      </p>
                    )}
                  </fieldset>
                )}

                {/* Step 3: Conditional Circumstances */}
                {step === 3 && (
                  <div className="space-y-5">
                    <div className="rounded-lg border border-[var(--hm-gold-soft)] bg-[var(--hm-gold-tint)]/50 p-3.5 text-xs text-[var(--hm-primary)]">
                      <strong className="font-semibold">Privacy Notice (ADR-016):</strong>{" "}
                      Do not enter passport numbers or upload identity files in
                      this public assessment. Supporting documents are only
                      uploaded later inside the authenticated Applicant Portal.
                    </div>

                    {(formData.areaOfInterest === "skilled" ||
                      formData.areaOfInterest === "employer_sponsored") && (
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="occupationField"
                            className="block text-xs font-semibold text-[var(--hm-primary)]"
                          >
                            General Occupation / Industry *
                          </label>
                          <input
                            id="occupationField"
                            type="text"
                            value={formData.occupationField}
                            onChange={(e) =>
                              updateField("occupationField", e.target.value)
                            }
                            placeholder="e.g., Software Engineering, Nursing"
                            className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] bg-white px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                          />
                          {errors.occupationField && (
                            <p role="alert" className="mt-1 text-xs text-[var(--hm-danger-fg)]">
                              {errors.occupationField}
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="experienceYears"
                            className="block text-xs font-semibold text-[var(--hm-primary)]"
                          >
                            Skilled Work Experience *
                          </label>
                          <select
                            id="experienceYears"
                            value={formData.experienceYears}
                            onChange={(e) =>
                              updateField("experienceYears", e.target.value)
                            }
                            className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] bg-white px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                          >
                            <option value="">Select range</option>
                            <option value="under_1">Under 1 year</option>
                            <option value="1_to_3">1 – 3 years</option>
                            <option value="3_to_5">3 – 5 years</option>
                            <option value="5_plus">5+ years</option>
                          </select>
                          {errors.experienceYears && (
                            <p role="alert" className="mt-1 text-xs text-[var(--hm-danger-fg)]">
                              {errors.experienceYears}
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    {formData.areaOfInterest === "student" && (
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="studyGoalLevel"
                            className="block text-xs font-semibold text-[var(--hm-primary)]"
                          >
                            Intended Study Level *
                          </label>
                          <select
                            id="studyGoalLevel"
                            value={formData.studyGoalLevel}
                            onChange={(e) =>
                              updateField("studyGoalLevel", e.target.value)
                            }
                            className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] bg-white px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                          >
                            <option value="">Select level</option>
                            <option value="bachelor">Bachelor Degree</option>
                            <option value="masters">Master / Postgraduate</option>
                            <option value="vet">VET / Diploma</option>
                            <option value="phd">Doctoral / Research</option>
                          </select>
                          {errors.studyGoalLevel && (
                            <p role="alert" className="mt-1 text-xs text-[var(--hm-danger-fg)]">
                              {errors.studyGoalLevel}
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="hasOfferLetter"
                            className="block text-xs font-semibold text-[var(--hm-primary)]"
                          >
                            Australian Institution Offer Status
                          </label>
                          <select
                            id="hasOfferLetter"
                            value={formData.hasOfferLetter}
                            onChange={(e) =>
                              updateField("hasOfferLetter", e.target.value)
                            }
                            className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] bg-white px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                          >
                            <option value="">Not sure / researching</option>
                            <option value="no">Not yet applied</option>
                            <option value="conditional">Conditional offer received</option>
                            <option value="coe">Unconditional offer / CoE stage</option>
                          </select>
                        </div>
                      </div>
                    )}

                    {formData.areaOfInterest === "partner_family" && (
                      <div>
                        <label
                          htmlFor="relationshipType"
                          className="block text-xs font-semibold text-[var(--hm-primary)]"
                        >
                          General Family / Partner Context *
                        </label>
                        <select
                          id="relationshipType"
                          value={formData.relationshipType}
                          onChange={(e) =>
                            updateField("relationshipType", e.target.value)
                          }
                          className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] bg-white px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                        >
                          <option value="">Select context</option>
                          <option value="spouse_partner">Spouse / De Facto Partner</option>
                          <option value="prospective_marriage">Prospective Marriage</option>
                          <option value="parent_child">Parent / Dependent Family</option>
                        </select>
                        {errors.relationshipType && (
                          <p role="alert" className="mt-1 text-xs text-[var(--hm-danger-fg)]">
                            {errors.relationshipType}
                          </p>
                        )}
                      </div>
                    )}

                    {formData.areaOfInterest === "refusal_art" && (
                      <div>
                        <label
                          htmlFor="decisionTimeline"
                          className="block text-xs font-semibold text-[var(--hm-primary)]"
                        >
                          Approximate Decision Notification Timeframe *
                        </label>
                        <select
                          id="decisionTimeline"
                          value={formData.decisionTimeline}
                          onChange={(e) =>
                            updateField("decisionTimeline", e.target.value)
                          }
                          className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] bg-white px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                        >
                          <option value="">Select timeframe</option>
                          <option value="within_7_days">Within the last 7 days (urgent)</option>
                          <option value="within_28_days">Within 8–28 days</option>
                          <option value="older">More than 28 days ago</option>
                        </select>
                        {errors.decisionTimeline && (
                          <p role="alert" className="mt-1 text-xs text-[var(--hm-danger-fg)]">
                            {errors.decisionTimeline}
                          </p>
                        )}
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="englishLevel"
                        className="block text-xs font-semibold text-[var(--hm-primary)]"
                      >
                        English Proficiency Stage (Optional)
                      </label>
                      <select
                        id="englishLevel"
                        value={formData.englishLevel}
                        onChange={(e) => updateField("englishLevel", e.target.value)}
                        className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] bg-white px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                      >
                        <option value="">Not specified</option>
                        <option value="planned">Test planned / not yet taken</option>
                        <option value="competent">Competent / Standard level</option>
                        <option value="proficient_superior">Proficient / Superior level</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="additionalNotes"
                        className="block text-xs font-semibold text-[var(--hm-primary)]"
                      >
                        Brief Context for Consultant Review (Optional)
                      </label>
                      <textarea
                        id="additionalNotes"
                        rows={3}
                        value={formData.additionalNotes}
                        onChange={(e) =>
                          updateField("additionalNotes", e.target.value)
                        }
                        placeholder="Share high-level goals only (no passport or confidential identity numbers)."
                        className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] bg-white px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                      />
                    </div>
                  </div>
                )}

                {/* Step 4: Contact Details */}
                {step === 4 && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="assessFullName"
                        className="block text-xs font-semibold text-[var(--hm-primary)]"
                      >
                        Full Name *
                      </label>
                      <input
                        id="assessFullName"
                        type="text"
                        value={formData.fullName}
                        onChange={(e) => updateField("fullName", e.target.value)}
                        placeholder="Fictional name for preview (e.g., Sana Tariq)"
                        className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] bg-white px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                      />
                      {errors.fullName && (
                        <p role="alert" className="mt-1 text-xs text-[var(--hm-danger-fg)]">
                          {errors.fullName}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="assessEmail"
                        className="block text-xs font-semibold text-[var(--hm-primary)]"
                      >
                        Email Address *
                      </label>
                      <input
                        id="assessEmail"
                        type="email"
                        value={formData.email}
                        onChange={(e) => updateField("email", e.target.value)}
                        placeholder="demo@example.invalid"
                        className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] bg-white px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                      />
                      {errors.email && (
                        <p role="alert" className="mt-1 text-xs text-[var(--hm-danger-fg)]">
                          {errors.email}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="assessPhone"
                        className="block text-xs font-semibold text-[var(--hm-primary)]"
                      >
                        Phone Number {formData.preferredContact === "phone" ? "*" : "(Optional)"}
                      </label>
                      <input
                        id="assessPhone"
                        type="tel"
                        value={formData.phone}
                        onChange={(e) => updateField("phone", e.target.value)}
                        placeholder="+61 400 000 000"
                        className="mt-1.5 w-full rounded-md border border-[var(--hm-border-strong)] bg-white px-3 py-2 text-sm text-[var(--hm-primary)] focus:border-[var(--hm-primary)]"
                      />
                      {errors.phone && (
                        <p role="alert" className="mt-1 text-xs text-[var(--hm-danger-fg)]">
                          {errors.phone}
                        </p>
                      )}
                    </div>

                    <div className="sm:col-span-2">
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
                              name="preferredContact"
                              checked={formData.preferredContact === method}
                              onChange={() => updateField("preferredContact", method)}
                            />
                            <span className="capitalize">{method}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Step 5: Review & Consent */}
                {step === 5 && (
                  <div className="space-y-5">
                    <div className="rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-4 text-sm text-[var(--hm-ink-body)] space-y-1.5">
                      <p>
                        <strong className="text-[var(--hm-primary)]">Pathway:</strong>{" "}
                        {selectedAreaLabel}
                      </p>
                      <p>
                        <strong className="text-[var(--hm-primary)]">Location:</strong>{" "}
                        {formData.locationStatus === "in_australia"
                          ? "In Australia"
                          : "Outside Australia"}
                      </p>
                      <p>
                        <strong className="text-[var(--hm-primary)]">Applicant Name:</strong>{" "}
                        {formData.fullName}
                      </p>
                      <p>
                        <strong className="text-[var(--hm-primary)]">Contact:</strong>{" "}
                        {formData.email} ({formData.preferredContact})
                      </p>
                    </div>

                    <div className="rounded-lg border border-[var(--hm-warning-border)] bg-[var(--hm-warning-bg)] p-4 text-xs leading-relaxed text-[var(--hm-warning-fg)]">
                      <div className="flex items-start gap-2">
                        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <p>
                          <strong>UNVERIFIED LEGAL DRAFT (LBV-11):</strong> When
                          you submit, your answers and contact details are sent
                          to HAMZ Migration for human review. This local
                          environment accepts synthetic data only.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <label className="flex items-start gap-2.5 text-sm text-[var(--hm-ink-body)]">
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={formData.privacyAcknowledged}
                          onChange={(e) =>
                            updateField("privacyAcknowledged", e.target.checked)
                          }
                        />
                        <span>
                          I understand this assessment prepares an enquiry for
                          professional human review and does not make an
                          automated visa eligibility determination.
                        </span>
                      </label>
                      {errors.privacyAcknowledged && (
                        <p role="alert" className="text-xs text-[var(--hm-danger-fg)]">
                          {errors.privacyAcknowledged}
                        </p>
                      )}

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
                            Privacy Policy (Draft)
                          </Link>{" "}
                          and consent to contact regarding this assessment.
                        </span>
                      </label>
                      {errors.consentToContact && (
                        <p role="alert" className="text-xs text-[var(--hm-danger-fg)]">
                          {errors.consentToContact}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {submitError && (
                  <p
                    role="alert"
                    className="mt-6 rounded-lg border border-[var(--hm-danger-border)] bg-[var(--hm-danger-bg)] p-3 text-sm text-[var(--hm-danger-fg)]"
                  >
                    {submitError}
                  </p>
                )}

                {/* Navigation Controls */}
                <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hm-border-subtle)] pt-6">
                  <Button
                    variant="secondary"
                    onClick={handleBack}
                    disabled={step === 1}
                  >
                    Back
                  </Button>

                  <div className="flex items-center gap-3">
                    {step < 5 ? (
                      <Button variant="primary" onClick={handleNext}>
                        Continue
                      </Button>
                    ) : (
                      <Button type="submit" variant="gold" disabled={submitting}>
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                        <span>{submitting ? "Submitting…" : "Submit assessment"}</span>
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </form>
        )}
      </Container>
    </section>
  );
}
