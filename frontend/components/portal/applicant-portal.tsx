"use client";

import { useState } from "react";
import { Bell, Briefcase, Calendar, FileCheck2, LayoutDashboard, MessageSquare, UserCog } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { AuthGate } from "@/components/workspace/auth-gate";
import { WorkspaceShell, type WorkspaceNavItem } from "@/components/workspace/workspace-shell";
import { OPEN_REQUEST_STATUSES, usePortalData } from "@/components/portal/portal-data";
import { PortalOverview } from "@/components/portal/portal-overview";
import { PortalCases } from "@/components/portal/portal-cases";
import { PortalDocuments } from "@/components/portal/portal-documents";
import { PortalAppointments } from "@/components/portal/portal-appointments";
import { PortalMessages } from "@/components/portal/portal-messages";
import { PortalNotifications } from "@/components/portal/portal-notifications";
import { PortalAccount } from "@/components/portal/portal-account";

export type PortalTab =
  | "overview"
  | "cases"
  | "messages"
  | "documents"
  | "appointments"
  | "notifications"
  | "account";

export function ApplicantPortal() {
  return (
    <AuthGate audience="applicant">
      <ApplicantPortalWorkspace />
    </AuthGate>
  );
}

function ApplicantPortalWorkspace() {
  const { isAuthenticated } = useAuth();
  const [tab, setTab] = useState<PortalTab>("overview");
  const data = usePortalData(isAuthenticated);

  const openRequests = (data.requests.data ?? []).filter((r) => OPEN_REQUEST_STATUSES.has(r.status)).length;
  const unread = (data.notifications.data ?? []).filter((n) => !n.read_at).length;
  const unreadMessages = data.unreadMessages.data?.unread_count ?? 0;

  const items: WorkspaceNavItem<PortalTab>[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "cases", label: "My cases", icon: Briefcase },
    { id: "messages", label: "Messages", icon: MessageSquare, count: unreadMessages },
    { id: "documents", label: "Documents", icon: FileCheck2, count: openRequests },
    { id: "appointments", label: "Appointments", icon: Calendar },
    { id: "notifications", label: "Notifications", icon: Bell, count: unread },
    { id: "account", label: "Account & security", icon: UserCog },
  ];

  return (
    <WorkspaceShell
      variant="portal"
      title="Client portal"
      navLabel="Client portal navigation"
      items={items}
      active={tab}
      onSelect={setTab}
    >
      {tab === "overview" && <PortalOverview data={data} onNavigate={setTab} />}
      {tab === "cases" && <PortalCases data={data} />}
      {tab === "messages" && <PortalMessages data={data} />}
      {tab === "documents" && <PortalDocuments data={data} />}
      {tab === "appointments" && <PortalAppointments data={data} />}
      {tab === "notifications" && <PortalNotifications data={data} />}
      {tab === "account" && <PortalAccount />}
    </WorkspaceShell>
  );
}
