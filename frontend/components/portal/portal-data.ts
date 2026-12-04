"use client";

import {
  bffClient,
  type BffApplicantEnquiry,
  type BffAppointment,
  type BffCaseClientDetail,
  type BffDocument,
  type BffDocumentRequest,
  type BffNotification,
} from "@/lib/bff-client";
import { useBffQuery, type BffQueryState } from "@/lib/hooks/use-bff-query";

export interface PortalData {
  cases: BffQueryState<BffCaseClientDetail[]>;
  enquiries: BffQueryState<BffApplicantEnquiry[]>;
  documents: BffQueryState<BffDocument[]>;
  requests: BffQueryState<BffDocumentRequest[]>;
  appointments: BffQueryState<BffAppointment[]>;
  notifications: BffQueryState<BffNotification[]>;
  unreadMessages: BffQueryState<{ unread_count: number }>;
}

/** Loads the signed-in applicant's own records. The backend scopes every call to the session. */
export function usePortalData(enabled: boolean): PortalData {
  return {
    cases: useBffQuery(() => bffClient.getApplicantCases(), [], enabled),
    enquiries: useBffQuery(() => bffClient.getApplicantEnquiries(), [], enabled),
    documents: useBffQuery(() => bffClient.getApplicantDocuments(), [], enabled),
    requests: useBffQuery(() => bffClient.getApplicantDocumentRequests(), [], enabled),
    appointments: useBffQuery(() => bffClient.getApplicantAppointments(), [], enabled),
    notifications: useBffQuery(() => bffClient.getApplicantNotifications({ limit: 50 }), [], enabled),
    unreadMessages: useBffQuery(() => bffClient.getApplicantUnreadMessageCount(), [], enabled),
  };
}

/** Requests still awaiting action from the applicant. */
export const OPEN_REQUEST_STATUSES = new Set(["REQUESTED", "REJECTED"]);

export function upcomingAppointments(appointments: BffAppointment[] | null): BffAppointment[] {
  const now = Date.now();
  return (appointments ?? [])
    .filter(
      (a) =>
        (a.status === "CONFIRMED" || a.status === "PENDING") &&
        new Date(a.effective_starts_at || a.starts_at).getTime() > now
    )
    .sort(
      (a, b) =>
        new Date(a.effective_starts_at || a.starts_at).getTime() -
        new Date(b.effective_starts_at || b.starts_at).getTime()
    );
}
