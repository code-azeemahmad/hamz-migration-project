/**
 * Browser-facing BFF API client.
 * Calls same-origin Next.js Route Handlers under /api/auth/...
 * Never exposes raw session tokens; never reads or stores session tokens in localStorage.
 * Maintains in-memory CSRF token issued by FastAPI via the Next.js BFF.
 */

export interface BffUser {
  id: string;
  email: string;
  full_name: string;
  phone?: string | null;
  status?: string;
  created_at?: string;
}

export interface BffSessionMeta {
  mfa_verified: boolean;
  mfa_enabled?: boolean;
  session_id?: string;
  expires_at?: string;
}

/** Exact shape of FastAPI `GET /api/v1/auth/me` (AuthMeResponse). */
export interface BffAuthMeRaw {
  user_id: string;
  email: string;
  full_name: string;
  roles: string[];
  permissions: string[];
  applicant_id: string | null;
  mfa_enabled: boolean;
  mfa_verified: boolean;
  csrf_token?: string;
}

/** Maps the backend's flat /auth/me payload to the nested shape the auth context uses. */
export function normalizeMe(raw: BffAuthMeRaw): BffMeResponse {
  return {
    user: { id: raw.user_id, email: raw.email, full_name: raw.full_name },
    roles: Array.isArray(raw.roles) ? raw.roles : [],
    permissions: Array.isArray(raw.permissions) ? raw.permissions : [],
    session: { mfa_verified: raw.mfa_verified, mfa_enabled: raw.mfa_enabled },
    csrf_token: raw.csrf_token ?? "",
  };
}

export interface BffMeResponse {
  user: BffUser;
  roles: string[];
  permissions: string[];
  session: BffSessionMeta;
  csrf_token: string;
}

export interface BffLoginResponse {
  message: string;
  user_id: string;
  status: string;
  mfa_required: boolean;
  /** MFA applies but no authenticator is set up yet: show enrolment, not the code prompt. */
  mfa_enrollment_required?: boolean;
  csrf_token?: string;
}

export interface BffMfaVerifyResponse {
  message: string;
  status: string;
  mfa_verified: boolean;
  csrf_token: string;
}

export interface BffMfaEnrollResponse {
  provisioning_uri: string;
  secret_base32: string;
}

export interface BffMfaConfirmResponse {
  mfa_enabled: boolean;
  recovery_codes: string[];
  csrf_token: string;
}

export interface BffAvailabilityRule {
  id: string;
  consultant_user_id: string;
  day_of_week: number; // 0 = Monday
  local_start_time: string; // "HH:MM:SS"
  local_end_time: string;
  iana_timezone: string;
  is_active: boolean;
  created_at: string;
}

export interface BffBlackout {
  id: string;
  consultant_user_id: string;
  starts_at: string;
  ends_at: string;
  reason: string | null;
  created_at: string;
}

export interface BffEnquiry {
  id: string;
  applicant_id?: string | null;
  assigned_to_user_id?: string | null;
  enquiry_type: string;
  status: string;
  full_name: string;
  email_normalized: string;
  phone?: string | null;
  preferred_contact_method: string;
  category: string;
  message?: string | null;
  source_page?: string | null;
  converted_at?: string | null;
  converted_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface BffApplicantEnquiry {
  id: string;
  enquiry_type: string;
  status: string;
  category: string;
  message?: string | null;
  created_at: string;
  updated_at: string;
}

export interface BffCaseEvent {
  id: string;
  case_id: string;
  actor_user_id?: string | null;
  event_type: string;
  from_status?: string | null;
  to_status?: string | null;
  is_client_visible: boolean;
  summary: string;
  created_at: string;
}

export interface BffCaseClientDetail {
  id: string;
  case_reference: string;
  visa_subclass_code: string;
  title: string;
  client_visible_status: string;
  created_at: string;
  updated_at: string;
  events: BffCaseEvent[];
}

export interface BffCaseInternalDetail {
  id: string;
  case_reference: string;
  applicant_id: string;
  applicant_name?: string | null;
  applicant_email?: string | null;
  source_enquiry_id?: string | null;
  assigned_consultant_id?: string | null;
  consultant_name?: string | null;
  visa_subclass_code: string;
  title: string;
  internal_status: string;
  client_visible_status: string;
  legal_hold: boolean;
  closed_at?: string | null;
  created_at: string;
  updated_at: string;
  events: BffCaseEvent[];
}

export interface BffInternalNote {
  id: string;
  case_id?: string | null;
  applicant_id: string;
  author_user_id: string;
  author_name?: string | null;
  body: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface BffTask {
  id: string;
  case_id?: string | null;
  applicant_id?: string | null;
  assigned_to_user_id?: string | null;
  created_by_user_id: string;
  title: string;
  description?: string | null;
  status: string;
  priority: string;
  due_at?: string | null;
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface BffDocument {
  id: string;
  applicant_id: string;
  case_id?: string | null;
  document_request_id?: string | null;
  uploaded_by: string;
  original_filename: string;
  content_type: string;
  file_size: number;
  checksum?: string | null;
  document_category: string;
  scan_status: string;
  document_status: string;
  is_client_visible: boolean;
  legal_hold: boolean;
  retention_until?: string | null;
  created_at: string;
  updated_at: string;
}

export interface BffDocumentVersion {
  id: string;
  document_id: string;
  version_number: number;
  checksum: string;
  file_size: number;
  scan_status: string;
  document_status: string;
  uploaded_by: string;
  created_at: string;
}

export interface BffDocumentScanResult {
  id: string;
  document_id: string;
  scanner_name: string;
  scanner_version?: string | null;
  signature_verified: boolean;
  malware_detected: boolean;
  result_code: string;
  scanned_at: string;
}

export interface BffDocumentDetail extends BffDocument {
  versions: BffDocumentVersion[];
  scan_results: BffDocumentScanResult[];
}

export interface BffDocumentRequest {
  id: string;
  applicant_id: string;
  case_id?: string | null;
  requested_by_user_id: string;
  category: string;
  title: string;
  instructions?: string | null;
  status: string;
  due_at?: string | null;
  rejection_reason?: string | null;
  created_at: string;
  updated_at: string;
}

export interface BffConsultationType {
  id: string;
  code: string;
  name: string;
  duration_minutes: number;
  buffer_before_minutes: number;
  buffer_after_minutes: number;
  is_publicly_bookable: boolean;
  is_active: boolean;
}

export interface BffTimeSlot {
  consultant_user_id: string;
  consultant_name?: string | null;
  starts_at: string;
  ends_at: string;
  local_starts_at: string;
  local_ends_at: string;
  duration_minutes: number;
}

export interface BffSlotSearchResponse {
  timezone: string;
  consultation_type: BffConsultationType;
  slots: BffTimeSlot[];
}

export interface BffMeetingDetail {
  meeting_provider: string;
  meeting_reference?: string | null;
  join_url?: string | null;
  office_location?: string | null;
}

export interface BffAppointmentEvent {
  id: string;
  event_type: string;
  reason?: string | null;
  occurred_at: string;
  actor_user_id?: string | null;
}

export interface BffAppointment {
  id: string;
  applicant_id?: string | null;
  applicant_name?: string | null;
  applicant_email?: string | null;
  consultant_user_id?: string | null;
  consultant_name?: string | null;
  consultation_type_id: string;
  consultation_type_name?: string | null;
  consultation_type_code?: string | null;
  rescheduled_from_id?: string | null;
  status: string;
  starts_at: string;
  ends_at: string;
  effective_starts_at?: string | null;
  effective_ends_at?: string | null;
  applicant_timezone: string;
  consultant_timezone: string;
  meeting_mode: string;
  meeting_details?: BffMeetingDetail | null;
  created_at: string;
  updated_at: string;
  events?: BffAppointmentEvent[];
}

export interface BffExternalCalendarConnection {
  id: string;
  consultant_user_id: string;
  provider: string;
  external_account_id: string;
  external_calendar_id: string;
  sync_status: string;
  consecutive_failures: number;
  last_synced_at?: string | null;
  last_error_code?: string | null;
}

export interface BffCalendarSyncTriggerResponse {
  status: string;
  synced_connections: number;
  recreated_events: number;
}

export interface BffNotification {
  id: string;
  user_id: string;
  applicant_id?: string | null;
  channel: string;
  template_code: string;
  subject?: string | null;
  status: string;
  read_at?: string | null;
  sent_at?: string | null;
  created_at: string;
}

export interface BffQueueStats {
  jobs_queued: number;
  jobs_sending: number;
  jobs_sent: number;
  jobs_failed: number;
  jobs_dead_letter: number;
  notifications_queued: number;
  notifications_sent: number;
  notifications_failed: number;
  reminders_queued: number;
  reminders_sent: number;
  reminders_cancelled: number;
}

export interface BffWorkerSweepResponse {
  status: string;
  jobs_processed: number;
  reminders_processed: number;
  errors_count: number;
  duration_seconds: number;
}

export interface BffApplicantProfile {
  id: string;
  full_name: string;
  email: string;
  preferred_timezone: string;
  status: string;
}

export interface BffStaffMember {
  id: string;
  full_name: string;
  roles: string[];
}

export interface BffAuditLogItem {
  id: string;
  action: string;
  resource_type: string;
  outcome: string;
  occurred_at: string;
}

export interface BffMessage {
  id: string;
  case_id: string | null;
  sender_role: "APPLICANT" | "STAFF";
  sender_name: string;
  body: string;
  created_at: string;
  read_by_applicant_at: string | null;
  read_by_staff_at: string | null;
}

export interface BffMessageThreadSummary {
  case_id: string;
  case_reference: string;
  applicant_name: string;
  last_message_at: string;
  unread_count: number;
}

export interface BffAssessment {
  id: string;
  enquiry_id: string;
  area_of_interest: string;
  location_status: string;
  schema_version: string;
  answers_json: Record<string, string>;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface BffPublicEnquiryPayload {
  full_name: string;
  email: string;
  phone?: string | null;
  preferred_contact_method: "EMAIL" | "PHONE";
  category: string;
  message: string;
  source_page?: string;
  consent_accepted: boolean;
  website?: string;
  form_started_at?: number;
}

export interface BffPublicAssessmentPayload {
  full_name: string;
  email: string;
  phone?: string | null;
  preferred_contact_method: "EMAIL" | "PHONE";
  area_of_interest: string;
  location_status: string;
  answers: Record<string, string>;
  source_page?: string;
  eligibility_disclaimer_acknowledged: boolean;
  consent_accepted: boolean;
  website?: string;
  form_started_at?: number;
}

export interface BffPublicSubmissionResponse {
  id: string;
  assessment_id?: string;
  status: string;
  created_at: string;
}

export interface BffError {
  detail: string;
  error?: string;
  status_code?: number;
}

// In-memory CSRF token store (never stored in localStorage)
let inMemoryCsrfToken: string | null = null;
let lastCsrfTimestamp = 0;
let inFlightBootstrap: Promise<{ data: { csrf_token: string } | null; error: BffError | null }> | null = null;

export function setCsrfToken(token: string | null, timestamp = Date.now()): void {
  if (token === null) {
    inMemoryCsrfToken = null;
    lastCsrfTimestamp = 0;
    return;
  }
  if (timestamp >= lastCsrfTimestamp) {
    inMemoryCsrfToken = token;
    lastCsrfTimestamp = timestamp;
  }
}

export function getCsrfToken(): string | null {
  return inMemoryCsrfToken;
}

async function bffFetch<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<{ data: T | null; error: BffError | null }> {
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers || {});
  const requestTimestamp = Date.now();

  headers.set("Accept", "application/json");

  // State-changing requests attach the in-memory CSRF token
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    if (inMemoryCsrfToken) {
      headers.set("X-CSRF-Token", inMemoryCsrfToken);
    }
  }

  if (options.body && typeof options.body === "object" && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  try {
    const res = await fetch(endpoint, {
      ...options,
      headers,
      credentials: "same-origin",
      cache: "no-store",
    });

    const data = await res.json().catch(() => null);

    if (!res.ok) {
      const err: BffError = {
        detail: data?.error?.message || data?.detail || `Request failed with status ${res.status}`,
        error: data?.error?.code || data?.error,
        status_code: res.status,
      };
      return { data: null, error: err };
    }

    // Automatically capture updated CSRF token if returned in body
    if (data && typeof data.csrf_token === "string") {
      setCsrfToken(data.csrf_token, requestTimestamp);
    }

    return { data: data as T, error: null };
  } catch (e) {
    return {
      data: null,
      error: {
        detail: e instanceof Error ? e.message : "Network error connecting to BFF",
        error: "NETWORK_ERROR",
        status_code: 503,
      },
    };
  }
}

export const bffClient = {
  // Registration
  register: (payload: {
    email: string;
    password: string;
    full_name: string;
    consent_accepted: boolean;
    preferred_timezone?: string;
  }) =>
    bffFetch<{ user_id: string; applicant_id: string; status: string; verification_required: boolean }>(
      "/api/auth/register",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  // Email verification
  verifyEmail: (token: string) =>
    bffFetch<{ message: string; status: string }>("/api/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),

  // Login
  login: (payload: { email: string; password: string }) =>
    bffFetch<BffLoginResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // MFA Challenge & Verification
  mfaChallenge: () =>
    bffFetch<{ message: string; mfa_required: boolean }>("/api/auth/mfa/challenge", {
      method: "POST",
    }),

  mfaVerify: (code: string) =>
    bffFetch<BffMfaVerifyResponse>("/api/auth/mfa/verify", {
      method: "POST",
      body: JSON.stringify({ code }),
    }),

  // Current authenticated user
  getMe: async () => {
    const res = await bffFetch<BffAuthMeRaw>("/api/auth/me");
    return res.data
      ? { data: normalizeMe(res.data), error: null }
      : { data: null as BffMeResponse | null, error: res.error };
  },

  // CSRF token bootstrap / recovery after browser reload with in-flight deduplication
  bootstrapCsrf: () => {
    if (inFlightBootstrap) {
      return inFlightBootstrap;
    }
    inFlightBootstrap = bffFetch<{ csrf_token: string }>("/api/auth/csrf-bootstrap", {
      method: "POST",
    }).finally(() => {
      inFlightBootstrap = null;
    });
    return inFlightBootstrap;
  },

  // Logout with automatic CSRF retry recovery
  logout: async () => {
    if (!inMemoryCsrfToken) {
      await bffClient.bootstrapCsrf();
    }
    let res = await bffFetch<{ message: string }>("/api/auth/logout", {
      method: "POST",
    });
    if (res.error?.error === "CSRF_INVALID" || res.error?.status_code === 403) {
      await bffClient.bootstrapCsrf();
      res = await bffFetch<{ message: string }>("/api/auth/logout", {
        method: "POST",
      });
    }
    setCsrfToken(null);
    return res;
  },

  // Revoke all sessions
  revokeAllSessions: () =>
    bffFetch<{ message: string; revoked_count: number }>("/api/auth/sessions/revoke-all", {
      method: "POST",
    }),

  // Password reset
  requestPasswordReset: (email: string) =>
    bffFetch<{ message: string; reset_token_stub?: string }>("/api/auth/password-reset/request", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  confirmPasswordReset: (payload: { token: string; new_password: string }) =>
    bffFetch<{ message: string }>("/api/auth/password-reset/confirm", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Password change
  changePassword: (payload: { current_password: string; new_password: string }) =>
    bffFetch<{ message?: string; csrf_token: string }>("/api/auth/password/change", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Session refresh with automatic CSRF retry recovery
  refreshSession: async () => {
    if (!inMemoryCsrfToken) {
      await bffClient.bootstrapCsrf();
    }
    let res = await bffFetch<{ message?: string; csrf_token: string }>("/api/auth/refresh", {
      method: "POST",
    });
    if (res.error?.error === "CSRF_INVALID" || res.error?.status_code === 403) {
      await bffClient.bootstrapCsrf();
      res = await bffFetch<{ message?: string; csrf_token: string }>("/api/auth/refresh", {
        method: "POST",
      });
    }
    return res;
  },

  // MFA Enrollment & Confirmation
  mfaEnroll: () => bffFetch<BffMfaEnrollResponse>("/api/auth/mfa/enroll", { method: "POST" }),

  mfaConfirm: (code: string) =>
    bffFetch<BffMfaConfirmResponse>("/api/auth/mfa/confirm", {
      method: "POST",
      body: JSON.stringify({ code }),
    }),

  mfaRemove: (current_password: string) =>
    bffFetch<{ message: string }>("/api/auth/mfa/remove", {
      method: "POST",
      body: JSON.stringify({ current_password }),
    }),

  // =========================================================================
  // WP10 Applicant Intake & Enquiries
  // =========================================================================

  submitApplicantEnquiry: (payload: {
    full_name: string;
    email: string;
    phone?: string | null;
    preferred_contact_method?: "EMAIL" | "PHONE";
    category: string;
    message: string;
    source_page?: string | null;
    consent_accepted: boolean;
  }) =>
    bffFetch<BffApplicantEnquiry>("/api/applicant/enquiries", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getApplicantEnquiries: () =>
    bffFetch<BffApplicantEnquiry[]>("/api/applicant/enquiries", {
      method: "GET",
    }),

  getAdminEnquiries: (params?: {
    status?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }) => {
    const query = new URLSearchParams();
    if (params?.status) query.set("status", params.status);
    if (params?.search) query.set("search", params.search);
    if (params?.limit) query.set("limit", String(params.limit));
    if (params?.offset) query.set("offset", String(params.offset));
    const qs = query.toString();
    return bffFetch<BffEnquiry[]>(`/api/admin/enquiries${qs ? `?${qs}` : ""}`, {
      method: "GET",
    });
  },

  updateEnquiryStatus: (
    enquiryId: string,
    payload: { status: string; assigned_to_user_id?: string | null }
  ) =>
    bffFetch<BffEnquiry>(`/api/admin/enquiries/${enquiryId}/status`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  convertEnquiryToCase: (
    enquiryId: string,
    payload: {
      visa_subclass_code: string;
      title: string;
      assigned_consultant_id?: string | null;
      initial_notes?: string | null;
    }
  ) =>
    bffFetch<BffCaseInternalDetail>(`/api/admin/enquiries/${enquiryId}/convert`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // =========================================================================
  // WP10 Cases Management
  // =========================================================================

  getApplicantCases: () =>
    bffFetch<BffCaseClientDetail[]>("/api/applicant/cases", {
      method: "GET",
    }),

  getApplicantCase: (caseId: string) =>
    bffFetch<BffCaseClientDetail>(`/api/applicant/cases/${caseId}`, {
      method: "GET",
    }),

  getAdminCases: (params?: {
    internal_status?: string;
    client_visible_status?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }) => {
    const query = new URLSearchParams();
    if (params?.internal_status) query.set("internal_status", params.internal_status);
    if (params?.client_visible_status) query.set("client_visible_status", params.client_visible_status);
    if (params?.search) query.set("search", params.search);
    if (params?.limit) query.set("limit", String(params.limit));
    if (params?.offset) query.set("offset", String(params.offset));
    const qs = query.toString();
    return bffFetch<BffCaseInternalDetail[]>(`/api/admin/cases${qs ? `?${qs}` : ""}`, {
      method: "GET",
    });
  },

  createCase: (payload: {
    applicant_id: string;
    visa_subclass_code: string;
    title: string;
    source_enquiry_id?: string | null;
    assigned_consultant_id?: string | null;
    initial_internal_status?: string;
    initial_client_status?: string;
  }) =>
    bffFetch<BffCaseInternalDetail>("/api/admin/cases", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getAdminCase: (caseId: string) =>
    bffFetch<BffCaseInternalDetail>(`/api/admin/cases/${caseId}`, {
      method: "GET",
    }),

  updateCaseStatus: (
    caseId: string,
    payload: {
      internal_status?: string | null;
      client_visible_status?: string | null;
      summary: string;
      is_client_visible?: boolean;
    }
  ) =>
    bffFetch<BffCaseInternalDetail>(`/api/admin/cases/${caseId}/status`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  assignConsultant: (caseId: string, consultantId: string | null) =>
    bffFetch<BffCaseInternalDetail>(`/api/admin/cases/${caseId}/assign`, {
      method: "POST",
      body: JSON.stringify({ consultant_id: consultantId }),
    }),

  // =========================================================================
  // WP10 Internal Notes & Tasks
  // =========================================================================

  getCaseNotes: (caseId: string) =>
    bffFetch<BffInternalNote[]>(`/api/admin/cases/${caseId}/notes`, {
      method: "GET",
    }),

  createCaseNote: (caseId: string, payload: { body: string; is_pinned?: boolean }) =>
    bffFetch<BffInternalNote>(`/api/admin/cases/${caseId}/notes`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getCaseTasks: (caseId: string) =>
    bffFetch<BffTask[]>(`/api/admin/cases/${caseId}/tasks`, {
      method: "GET",
    }),

  createCaseTask: (
    caseId: string,
    payload: {
      title: string;
      description?: string | null;
      priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
      assigned_to_user_id?: string | null;
      due_at?: string | null;
    }
  ) =>
    bffFetch<BffTask>(`/api/admin/cases/${caseId}/tasks`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateTask: (
    taskId: string,
    payload: {
      title?: string | null;
      description?: string | null;
      status?: "OPEN" | "IN_PROGRESS" | "BLOCKED" | "DONE" | "CANCELLED" | null;
      priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT" | null;
      assigned_to_user_id?: string | null;
      due_at?: string | null;
    }
  ) =>
    bffFetch<BffTask>(`/api/admin/tasks/${taskId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  // =========================================================================
  // WP11 Document Management
  // =========================================================================

  uploadApplicantDocument: (formData: FormData) =>
    bffFetch<BffDocument>("/api/applicant/documents", {
      method: "POST",
      body: formData,
    }),

  uploadApplicantDocumentVersion: (documentId: string, formData: FormData) =>
    bffFetch<BffDocumentVersion>(`/api/applicant/documents/${documentId}/versions`, {
      method: "POST",
      body: formData,
    }),

  getApplicantDocuments: (params?: { caseId?: string; category?: string }) => {
    const query = new URLSearchParams();
    if (params?.caseId) query.set("case_id", params.caseId);
    if (params?.category) query.set("category", params.category);
    const qs = query.toString();
    return bffFetch<BffDocument[]>(`/api/applicant/documents${qs ? `?${qs}` : ""}`, {
      method: "GET",
    });
  },

  getApplicantDocument: (documentId: string) =>
    bffFetch<BffDocument>(`/api/applicant/documents/${documentId}`, {
      method: "GET",
    }),

  getApplicantDocumentRequests: (caseId?: string) => {
    const query = new URLSearchParams();
    if (caseId) query.set("case_id", caseId);
    const qs = query.toString();
    return bffFetch<BffDocumentRequest[]>(`/api/applicant/documents/requests${qs ? `?${qs}` : ""}`, {
      method: "GET",
    });
  },

  getAdminDocuments: (params?: {
    applicantId?: string;
    caseId?: string;
    category?: string;
    status?: string;
    limit?: number;
    offset?: number;
  }) => {
    const query = new URLSearchParams();
    if (params?.applicantId) query.set("applicant_id", params.applicantId);
    if (params?.caseId) query.set("case_id", params.caseId);
    if (params?.category) query.set("category", params.category);
    if (params?.status) query.set("status", params.status);
    if (params?.limit) query.set("limit", String(params.limit));
    if (params?.offset) query.set("offset", String(params.offset));
    const qs = query.toString();
    return bffFetch<BffDocument[]>(`/api/admin/documents${qs ? `?${qs}` : ""}`, {
      method: "GET",
    });
  },

  getAdminDocumentDetail: (documentId: string) =>
    bffFetch<BffDocumentDetail>(`/api/admin/documents/${documentId}`, {
      method: "GET",
    }),

  createAdminDocumentRequest: (payload: {
    applicant_id: string;
    category: string;
    title: string;
    case_id?: string | null;
    instructions?: string | null;
    due_at?: string | null;
  }) =>
    bffFetch<BffDocumentRequest>("/api/admin/documents/requests", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getAdminDocumentRequests: (params?: { applicantId?: string; caseId?: string }) => {
    const query = new URLSearchParams();
    if (params?.applicantId) query.set("applicant_id", params.applicantId);
    if (params?.caseId) query.set("case_id", params.caseId);
    const qs = query.toString();
    return bffFetch<BffDocumentRequest[]>(`/api/admin/documents/requests${qs ? `?${qs}` : ""}`, {
      method: "GET",
    });
  },

  // WP12 Appointment Scheduling & Calendar
  getPublicConsultationTypes: () =>
    bffFetch<BffConsultationType[]>("/api/public/booking/consultation-types", {
      method: "GET",
    }),

  getPublicBookingSlots: (params: {
    consultationTypeId: string;
    startDate: string;
    endDate: string;
    timezone?: string;
    consultantUserId?: string;
  }) => {
    const query = new URLSearchParams();
    query.set("consultation_type_id", params.consultationTypeId);
    query.set("start_date", params.startDate);
    query.set("end_date", params.endDate);
    if (params.timezone) query.set("timezone", params.timezone);
    if (params.consultantUserId) query.set("consultant_user_id", params.consultantUserId);
    return bffFetch<BffSlotSearchResponse>(`/api/public/booking/slots?${query.toString()}`, {
      method: "GET",
    });
  },

  bookAppointment: (payload: {
    consultation_type_id: string;
    starts_at: string;
    applicant_timezone: string;
    consultant_user_id?: string | null;
    meeting_mode?: string;
    case_id?: string | null;
    enquiry_id?: string | null;
    notes?: string | null;
    idempotency_key?: string | null;
  }) =>
    bffFetch<BffAppointment>("/api/applicant/appointments", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getApplicantAppointments: () =>
    bffFetch<BffAppointment[]>("/api/applicant/appointments", {
      method: "GET",
    }),

  getApplicantAppointment: (appointmentId: string) =>
    bffFetch<BffAppointment>(`/api/applicant/appointments/${appointmentId}`, {
      method: "GET",
    }),

  rescheduleApplicantAppointment: (
    appointmentId: string,
    payload: {
      new_starts_at: string;
      reason?: string | null;
      applicant_timezone?: string | null;
    }
  ) =>
    bffFetch<BffAppointment>(`/api/applicant/appointments/${appointmentId}/reschedule`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  cancelApplicantAppointment: (
    appointmentId: string,
    payload: { reason: string }
  ) =>
    bffFetch<BffAppointment>(`/api/applicant/appointments/${appointmentId}/cancel`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getAdminAppointments: (params?: {
    status?: string;
    consultantUserId?: string;
    fromDate?: string;
    toDate?: string;
  }) => {
    const query = new URLSearchParams();
    if (params?.status) query.set("status", params.status);
    if (params?.consultantUserId) query.set("consultant_user_id", params.consultantUserId);
    if (params?.fromDate) query.set("from_date", params.fromDate);
    if (params?.toDate) query.set("to_date", params.toDate);
    const qs = query.toString();
    return bffFetch<BffAppointment[]>(`/api/admin/appointments${qs ? `?${qs}` : ""}`, {
      method: "GET",
    });
  },

  adminOverrideAppointment: (
    appointmentId: string,
    payload: {
      starts_at?: string | null;
      consultant_user_id?: string | null;
      status?: string | null;
      manual_meeting_url?: string | null;
      office_location?: string | null;
      reason: string;
    }
  ) =>
    bffFetch<BffAppointment>(`/api/admin/appointments/${appointmentId}/override`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getAdminCalendarSyncStatus: () =>
    bffFetch<BffExternalCalendarConnection[]>("/api/admin/appointments/sync-status", {
      method: "GET",
    }),

  triggerAdminCalendarSync: () =>
    bffFetch<BffCalendarSyncTriggerResponse>("/api/admin/appointments/sync-trigger", {
      method: "POST",
    }),

  getApplicantNotifications: (params?: { limit?: number; offset?: number }) => {
    const query = new URLSearchParams();
    if (params?.limit) query.set("limit", String(params.limit));
    if (params?.offset) query.set("offset", String(params.offset));
    const qs = query.toString();
    return bffFetch<BffNotification[]>(`/api/applicant/notifications${qs ? `?${qs}` : ""}`, {
      method: "GET",
    });
  },

  markNotificationRead: (notificationId: string) =>
    bffFetch<BffNotification>(`/api/applicant/notifications/${notificationId}/read`, {
      method: "PATCH",
    }),

  // =========================================================================
  // WP15 Portal & Staff Workspace
  // =========================================================================

  getApplicantProfile: () =>
    bffFetch<BffApplicantProfile>("/api/applicant/profile", { method: "GET" }),

  getAdminStaff: () => bffFetch<BffStaffMember[]>("/api/admin/staff", { method: "GET" }),

  // Consultant's own weekly hours and time off (HM-039). The server scopes them to the caller.
  getMyAvailability: () => bffFetch<BffAvailabilityRule[]>("/api/admin/availability"),
  addMyAvailability: (rule: {
    day_of_week: number;
    local_start_time: string;
    local_end_time: string;
    iana_timezone: string;
  }) =>
    bffFetch<BffAvailabilityRule>("/api/admin/availability", {
      method: "POST",
      body: JSON.stringify(rule),
    }),
  deleteMyAvailability: (id: string) =>
    bffFetch<null>(`/api/admin/availability/${encodeURIComponent(id)}`, { method: "DELETE" }),
  getMyBlackouts: () => bffFetch<BffBlackout[]>("/api/admin/blackouts"),
  addMyBlackout: (b: { starts_at: string; ends_at: string; reason?: string }) =>
    bffFetch<BffBlackout>("/api/admin/blackouts", { method: "POST", body: JSON.stringify(b) }),
  deleteMyBlackout: (id: string) =>
    bffFetch<null>(`/api/admin/blackouts/${encodeURIComponent(id)}`, { method: "DELETE" }),

  getAdminAuditLogs: () =>
    bffFetch<BffAuditLogItem[]>("/api/admin/audit-logs", { method: "GET" }),

  reviewDocumentRequest: (
    requestId: string,
    payload: { decision: "ACCEPTED" | "REJECTED"; rejection_reason?: string | null }
  ) =>
    bffFetch<BffDocumentRequest>(
      `/api/admin/documents/requests/${encodeURIComponent(requestId)}/review`,
      { method: "POST", body: JSON.stringify(payload) }
    ),

  // =========================================================================
  // WP16 Public forms & client-staff messaging
  // =========================================================================

  submitPublicEnquiry: (payload: BffPublicEnquiryPayload) =>
    bffFetch<BffPublicSubmissionResponse>("/api/public/enquiries", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  submitPublicAssessment: (payload: BffPublicAssessmentPayload) =>
    bffFetch<BffPublicSubmissionResponse>("/api/public/assessments", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getAdminEnquiryAssessment: (enquiryId: string) =>
    bffFetch<BffAssessment>(`/api/admin/enquiries/${encodeURIComponent(enquiryId)}/assessment`, {
      method: "GET",
    }),

  getApplicantMessages: (caseId: string) =>
    bffFetch<BffMessage[]>(`/api/applicant/cases/${encodeURIComponent(caseId)}/messages`, {
      method: "GET",
    }),

  sendApplicantMessage: (caseId: string, body: string) =>
    bffFetch<BffMessage>(`/api/applicant/cases/${encodeURIComponent(caseId)}/messages`, {
      method: "POST",
      body: JSON.stringify({ body }),
    }),

  markApplicantMessagesRead: (caseId: string) =>
    bffFetch<{ marked_read: number }>(
      `/api/applicant/cases/${encodeURIComponent(caseId)}/messages/read`,
      { method: "POST" }
    ),

  getApplicantUnreadMessageCount: () =>
    bffFetch<{ unread_count: number }>("/api/applicant/messages/unread-count", { method: "GET" }),

  getAdminMessageThreads: (params?: { unreadOnly?: boolean; limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.unreadOnly) query.set("unread_only", "true");
    if (params?.limit) query.set("limit", String(params.limit));
    const qs = query.toString();
    return bffFetch<BffMessageThreadSummary[]>(`/api/admin/messages/threads${qs ? `?${qs}` : ""}`, {
      method: "GET",
    });
  },

  getAdminCaseMessages: (caseId: string) =>
    bffFetch<BffMessage[]>(`/api/admin/cases/${encodeURIComponent(caseId)}/messages`, {
      method: "GET",
    }),

  sendAdminCaseMessage: (caseId: string, body: string) =>
    bffFetch<BffMessage>(`/api/admin/cases/${encodeURIComponent(caseId)}/messages`, {
      method: "POST",
      body: JSON.stringify({ body }),
    }),

  markAdminCaseMessagesRead: (caseId: string) =>
    bffFetch<{ marked_read: number }>(
      `/api/admin/cases/${encodeURIComponent(caseId)}/messages/read`,
      { method: "POST" }
    ),

  getAdminJobStatus: () =>
    bffFetch<BffQueueStats>("/api/admin/jobs/status", {
      method: "GET",
    }),

  triggerAdminJobSweep: (batchSize?: number) => {
    const query = new URLSearchParams();
    if (batchSize) query.set("batch_size", String(batchSize));
    const qs = query.toString();
    return bffFetch<BffWorkerSweepResponse>(`/api/admin/jobs/sweep${qs ? `?${qs}` : ""}`, {
      method: "POST",
    });
  },
};
