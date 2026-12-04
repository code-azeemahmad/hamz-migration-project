"use client";

import {
  Calendar,
  FileText,
  FolderLock,
  Inbox,
  LayoutDashboard,
  MessageSquare,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { AuthGate } from "@/components/workspace/auth-gate";
import { WorkspaceShell, type WorkspaceNavItem } from "@/components/workspace/workspace-shell";
import { AdminOverview } from "@/components/admin/admin-overview";
import { AdminEnquiries } from "@/components/admin/admin-enquiries";
import { AdminCases } from "@/components/admin/admin-cases";
import { AdminMessages, useMessageThreads } from "@/components/admin/admin-messages";
import { AdminDocuments } from "@/components/admin/admin-documents";
import { AdminAppointments } from "@/components/admin/admin-appointments";
import { AdminOperations } from "@/components/admin/admin-operations";
import { bffClient } from "@/lib/bff-client";
import { useBffQuery } from "@/lib/hooks/use-bff-query";
import { setSearchParams, useSearchParam } from "@/lib/hooks/use-search-param";

export type AdminSection =
  | "overview"
  | "enquiries"
  | "cases"
  | "messages"
  | "documents"
  | "appointments"
  | "operations";

export function StaffWorkspace() {
  return (
    <AuthGate audience="staff">
      <StaffWorkspaceInner />
    </AuthGate>
  );
}

function StaffWorkspaceInner() {
  const { isAuthenticated, hasPermission, roles } = useAuth();
  // Section and open case live in the URL (?section=cases&case=<id>), so reload, bookmarks
  // and Back work. The id only opens a page; the server still checks access to the case.
  const sectionParam = useSearchParam("section");
  const focusCaseId = useSearchParam("case");
  const staff = useBffQuery(() => bffClient.getAdminStaff(), [], isAuthenticated && hasPermission("case:read"));
  const threads = useMessageThreads();
  const unreadThreads = (threads.data ?? []).filter((t) => t.unread_count > 0).length;

  const canSeeOperations =
    hasPermission("audit:read") || roles.includes("super_admin") || roles.includes("operations_staff");

  const items: WorkspaceNavItem<AdminSection>[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    ...(hasPermission("enquiry:read") ? [{ id: "enquiries" as const, label: "Enquiries", icon: Inbox }] : []),
    ...(hasPermission("case:read") ? [{ id: "cases" as const, label: "Cases", icon: FileText }] : []),
    ...(hasPermission("message:read")
      ? [{ id: "messages" as const, label: "Messages", icon: MessageSquare, count: unreadThreads }]
      : []),
    ...(hasPermission("document:read") ? [{ id: "documents" as const, label: "Documents", icon: FolderLock }] : []),
    ...(hasPermission("appointment:read")
      ? [{ id: "appointments" as const, label: "Appointments", icon: Calendar }]
      : []),
    ...(canSeeOperations ? [{ id: "operations" as const, label: "Audit & operations", icon: ShieldCheck }] : []),
  ];

  // A section the user may not open (or a mistyped one) falls back to the overview.
  const section: AdminSection = items.some((i) => i.id === sectionParam) ? (sectionParam as AdminSection) : "overview";

  const setSection = (next: AdminSection) =>
    setSearchParams({ section: next === "overview" ? null : next, case: null });

  const setFocusCaseId = (caseId: string | null) => setSearchParams({ section: "cases", case: caseId });

  const openCase = (caseId: string) => setFocusCaseId(caseId);

  const selectSection = (next: AdminSection) => {
    // Refresh unread counts when returning to the inbox (threads may have been read in a case).
    if (next === "messages") void threads.reload();
    setSection(next);
  };

  const consultants = (staff.data ?? []).filter((m) => m.roles.includes("consultant"));

  return (
    <WorkspaceShell
      variant="staff"
      title="Staff workspace"
      navLabel="Staff workspace navigation"
      items={items}
      active={section}
      onSelect={selectSection}
      hrefFor={(id) => (id === "overview" ? "/admin" : `/admin?section=${id}`)}
    >
      {section === "overview" && <AdminOverview onNavigate={setSection} />}
      {section === "enquiries" && <AdminEnquiries consultants={consultants} onOpenCase={openCase} />}
      {section === "cases" && (
        <AdminCases
          staff={staff.data ?? []}
          consultants={consultants}
          focusCaseId={focusCaseId}
          onFocusCase={setFocusCaseId}
        />
      )}
      {section === "messages" && <AdminMessages threads={threads} onOpenCase={openCase} />}
      {section === "documents" && <AdminDocuments onOpenCase={openCase} />}
      {section === "appointments" && <AdminAppointments consultants={consultants} />}
      {section === "operations" && <AdminOperations />}
    </WorkspaceShell>
  );
}
