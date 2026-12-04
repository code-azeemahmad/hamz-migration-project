export type AssessmentArea =
  | "skilled"
  | "student"
  | "partner_family"
  | "employer_sponsored"
  | "visitor"
  | "refusal_art"
  | "other";

export type LocationStatus = "in_australia" | "outside_australia";

export type PreferredContactMethod = "email" | "phone";

export interface SmartAssessmentFormData {
  areaOfInterest: AssessmentArea | "";
  locationStatus: LocationStatus | "";
  occupationField: string;
  experienceYears: string;
  englishLevel: string;
  studyGoalLevel: string;
  hasOfferLetter: string;
  relationshipType: string;
  hasEmployerSponsor: string;
  decisionTimeline: string;
  additionalNotes: string;
  fullName: string;
  email: string;
  phone: string;
  preferredContact: PreferredContactMethod;
  privacyAcknowledged: boolean;
  consentToContact: boolean;
}

export interface ContactEnquiryFormData {
  fullName: string;
  email: string;
  phone: string;
  category: string;
  preferredContact: PreferredContactMethod;
  message: string;
  consentToContact: boolean;
}

export type FormFieldErrors<T> = Partial<Record<keyof T, string>>;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+\d\s()-]{7,20}$/;

export function validateContactEnquiry(
  data: ContactEnquiryFormData
): FormFieldErrors<ContactEnquiryFormData> {
  const errors: FormFieldErrors<ContactEnquiryFormData> = {};

  if (!data.fullName.trim() || data.fullName.trim().length < 2) {
    errors.fullName = "Please enter your full name (at least 2 characters).";
  }
  if (!EMAIL_REGEX.test(data.email.trim())) {
    errors.email = "Please enter a valid email address.";
  }
  if (data.phone.trim() && !PHONE_REGEX.test(data.phone.trim())) {
    errors.phone = "Please enter a valid phone number (7–20 digits/symbols).";
  }
  if (!data.category.trim()) {
    errors.category = "Please select an enquiry category.";
  }
  if (!data.message.trim() || data.message.trim().length < 15) {
    errors.message =
      "Please share a short summary (at least 15 characters) without passport numbers.";
  }
  if (!data.consentToContact) {
    errors.consentToContact =
      "Please acknowledge the draft privacy notice and consent to contact.";
  }

  return errors;
}

export function validateAssessmentStep(
  step: number,
  data: SmartAssessmentFormData
): FormFieldErrors<SmartAssessmentFormData> {
  const errors: FormFieldErrors<SmartAssessmentFormData> = {};

  if (step === 1 && !data.areaOfInterest) {
    errors.areaOfInterest = "Please choose an area of interest to continue.";
  }

  if (step === 2 && !data.locationStatus) {
    errors.locationStatus = "Please select whether you are currently in or outside Australia.";
  }

  if (step === 3) {
    if (
      data.areaOfInterest === "skilled" ||
      data.areaOfInterest === "employer_sponsored"
    ) {
      if (!data.occupationField.trim()) {
        errors.occupationField = "Please provide your general occupation or field.";
      }
      if (!data.experienceYears) {
        errors.experienceYears = "Please select your approximate work experience.";
      }
    }
    if (data.areaOfInterest === "student" && !data.studyGoalLevel) {
      errors.studyGoalLevel = "Please select your intended study level.";
    }
    if (data.areaOfInterest === "partner_family" && !data.relationshipType) {
      errors.relationshipType = "Please select your general family pathway context.";
    }
    if (data.areaOfInterest === "refusal_art" && !data.decisionTimeline) {
      errors.decisionTimeline = "Please indicate the approximate decision timeframe.";
    }
  }

  if (step === 4) {
    if (!data.fullName.trim() || data.fullName.trim().length < 2) {
      errors.fullName = "Please enter your full name.";
    }
    if (!EMAIL_REGEX.test(data.email.trim())) {
      errors.email = "Please enter a valid email address.";
    }
    if (
      (data.preferredContact === "phone" || data.phone.trim().length > 0) &&
      !PHONE_REGEX.test(data.phone.trim())
    ) {
      errors.phone = "Please provide a valid phone number.";
    }
  }

  if (step === 5) {
    if (!data.privacyAcknowledged) {
      errors.privacyAcknowledged =
        "Please acknowledge that this preview is not an automated eligibility determination.";
    }
    if (!data.consentToContact) {
      errors.consentToContact =
        "Please confirm consent to contact under the draft collection notice.";
    }
  }

  return errors;
}

/** Short, non-sensitive reference shown to the person who submitted a public form. */
export function enquiryReference(id: string): string {
  return `ENQ-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

/** Maps BFF/backend status codes to plain-language messages. No backend detail is echoed. */
export function publicSubmitErrorMessage(status?: number): string {
  if (status === 409) {
    return "We already received a very similar enquiry from you in the last few minutes. There is no need to send it again.";
  }
  if (status === 400 || status === 422) {
    return "Some details could not be accepted. Please check the form and try again.";
  }
  if (status === 403) {
    return "Your request could not be verified. Please refresh the page and try again.";
  }
  if (status === 429) {
    return "Too many submissions. Please wait a few minutes and try again.";
  }
  return "We could not send your enquiry right now. Please try again shortly or contact us by phone.";
}
