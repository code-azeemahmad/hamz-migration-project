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
  phone: string | null;
  status: string;
  created_at: string;
}

export interface BffSessionMeta {
  session_id: string;
  mfa_verified: boolean;
  expires_at: string;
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
  csrf_token?: string;
}

export interface BffMfaVerifyResponse {
  message: string;
  status: string;
  mfa_verified: boolean;
  csrf_token: string;
}

export interface BffMfaEnrollResponse {
  secret: string;
  provisioning_uri: string;
  issuer: string;
  account_name: string;
}

export interface BffMfaConfirmResponse {
  message: string;
  status: string;
  recovery_codes: string[];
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
  getMe: () => bffFetch<BffMeResponse>("/api/auth/me"),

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
};
