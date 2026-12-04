"use client";

import { useState } from "react";
import {
  Calendar,
  FileText,
  FolderLock,
  Inbox,
  LayoutDashboard,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { AuthGate } from "@/components/workspace/auth-gate";
import { WorkspaceShell, type WorkspaceNavItem } from "@/components/workspace/workspace-shell";
import { AdminOverview } from "@/components/admin/admin-overview";
import { AdminEnquiries } from "@/components/admin/admin-enquiries";
import { AdminCases } from "@/components/admin/admin-cases";
import { AdminDocuments } from "@/components/admin/admin-documents";
import { AdminAppointments } from "@/components/admin/admin-appointments";
import { AdminOperations } from "@/components/admin/admin-operations";
import { bffClient } from "@/lib/bff-client";
import { useBffQuery } from "@/lib/hooks/use-bff-query";

export type AdminSection = "overview" | "enquiries" | "cases" | "documents" | "appointments" | "operations";

export function StaffWorkspace() {
  return (
    <AuthGate audience="staff">
      <StaffWorkspaceInner />
    </AuthGate>
  );
}

function StaffWorkspaceInner() {
  const { isAuthenticated, hasPermission, roles } = useAuth();
  const [section, setSection] = useState<AdminSection>("overview");
  const [focusCaseId, setFocusCaseId] = useState<string | null>(null);
  const staff = useBffQuery(() => bffClient.getAdminStaff(), [], isAuthenticated && hasPermission("case:read"));

  const canSeeOperations =
    hasPermission("audit:read") || roles.includes("super_admin") || roles.includes("operations_staff");

  const items: WorkspaceNavItem<AdminSection>[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    ...(hasPermission("enquiry:read") ? [{ id: "enquiries" as const, label: "Enquiries", icon: Inbox }] : []),
    ...(hasPermission("case:read") ? [{ id: "cases" as const, label: "Cases", icon: FileText }] : []),
    ...(hasPermission("document:read") ? [{ id: "documents" as const, label: "Documents", icon: FolderLock }] : []),
    ...(hasPermission("appointment:read")
      ? [{ id: "appointments" as const, label: "Appointments", icon: Calendar }]
      : []),
    ...(canSeeOperations ? [{ id: "operations" as const, label: "Audit & operations", icon: ShieldCheck }] : []),
  ];

  const openCase = (caseId: string) => {
    setFocusCaseId(caseId);
    setSection("cases");
  };

  const consultants = (staff.data ?? []).filter((m) => m.roles.includes("consultant"));

  return (
    <WorkspaceShell
      variant="staff"
      title="Staff workspace"
      navLabel="Staff workspace navigation"
      items={items}
      active={section}
      onSelect={setSection}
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
      {section === "documents" && <AdminDocuments onOpenCase={openCase} />}
      {section === "appointments" && <AdminAppointments />}
      {section === "operations" && <AdminOperations />}
    </WorkspaceShell>
  );
}
