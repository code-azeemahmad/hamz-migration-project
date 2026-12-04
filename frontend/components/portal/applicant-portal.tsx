"use client";

import { useEffect, useState } from "react";
import { Bell, Briefcase, Calendar, FileCheck2, LayoutDashboard, MessageSquare, UserCog } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { AuthGate } from "@/components/workspace/auth-gate";
import { WorkspaceShell, type WorkspaceNavItem } from "@/components/workspace/workspace-shell";
import { OPEN_REQUEST_STATUSES, usePortalData } from "@/components/portal/portal-data";
import { PortalOverview } from "@/components/portal/portal-overview";
import { PortalCases } from "@/components/portal/portal-cases";
import { PortalDocuments } from "@/components/portal/portal-documents";
import { PortalAppointments, type BookingRequest } from "@/components/portal/portal-appointments";
import { PortalMessages } from "@/components/portal/portal-messages";
import { PortalNotifications } from "@/components/portal/portal-notifications";
import { PortalAccount } from "@/components/portal/portal-account";
import { parseBookingRequest } from "@/lib/utilities/booking-handoff";
import { setSearchParams, useSearchParam } from "@/lib/hooks/use-search-param";

export const PORTAL_TABS = [
  "overview",
  "cases",
  "messages",
  "documents",
  "appointments",
  "notifications",
  "account",
] as const;
export type PortalTab = (typeof PORTAL_TABS)[number];

const isPortalTab = (value: string | null): value is PortalTab =>
  value !== null && (PORTAL_TABS as readonly string[]).includes(value);

export function ApplicantPortal() {
  return (
    <AuthGate audience="applicant">
      <ApplicantPortalWorkspace />
    </AuthGate>
  );
}

function ApplicantPortalWorkspace() {
  const { isAuthenticated } = useAuth();
  // The open section lives in the URL (?section=…), so reload, bookmarks and Back work.
  const sectionParam = useSearchParam("section");
  const tab: PortalTab = isPortalTab(sectionParam) ? sectionParam : "overview";
  const setTab = (next: PortalTab, options?: { replace?: boolean }) =>
    setSearchParams({ section: next === "overview" ? null : next }, options);
  const [bookingRequest, setBookingRequest] = useState<BookingRequest | null>(null);
  const data = usePortalData(isAuthenticated);

  // `/portal?book=1&…` (from the public booking page, via sign-in) opens the booking form,
  // prefilled with the chosen time. The query is then removed so a reload or shared URL
  // does not reopen it. Read once on mount from window.location (no Suspense boundary needed).
  useEffect(() => {
    const request = parseBookingRequest(window.location.search);
    if (!request.open) return;
    // Replace the hand-off query with the plain section, so a reload does not reopen it.
    window.history.replaceState(window.history.state, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off read of the URL on mount
    setBookingRequest({ preselection: request.preselection });
    setTab("appointments", { replace: true });
  }, []);

  const selectTab = (next: PortalTab) => {
    setBookingRequest(null);
    setTab(next);
  };

  const openRequests = (data.requests.data ?? []).filter((r) => OPEN_REQUEST_STATUSES.has(r.status)).length;
  const unread = (data.notifications.data ?? []).filter((n) => !n.read_at).length;
  const unreadMessages = data.unreadMessages.data?.unread_count ?? 0;

  const items: WorkspaceNavItem<PortalTab>[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "cases", label: "My cases", icon: Briefcase },
    { id: "messages", label: "Messages", icon: MessageSquare, count: unreadMessages, countLabel: "unread" },
    { id: "documents", label: "Documents", icon: FileCheck2, count: openRequests, countLabel: "requested" },
    { id: "appointments", label: "Appointments", icon: Calendar },
    { id: "notifications", label: "Notifications", icon: Bell, count: unread, countLabel: "unread" },
    { id: "account", label: "Account & security", icon: UserCog },
  ];

  return (
    <WorkspaceShell
      variant="portal"
      title="Client portal"
      navLabel="Client portal navigation"
      items={items}
      active={tab}
      onSelect={selectTab}
      hrefFor={(id) => (id === "overview" ? "/portal" : `/portal?section=${id}`)}
    >
      {tab === "overview" && (
        <PortalOverview
          data={data}
          onNavigate={selectTab}
          onBook={() => {
            setBookingRequest({ preselection: null });
            setTab("appointments");
          }}
        />
      )}
      {tab === "cases" && <PortalCases data={data} />}
      {tab === "messages" && <PortalMessages data={data} />}
      {tab === "documents" && <PortalDocuments data={data} />}
      {tab === "appointments" && <PortalAppointments data={data} initialBooking={bookingRequest} />}
      {tab === "notifications" && <PortalNotifications data={data} onNavigate={selectTab} />}
      {tab === "account" && <PortalAccount />}
    </WorkspaceShell>
  );
}
