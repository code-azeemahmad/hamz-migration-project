"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Calendar,
  CheckCircle2,
  FileText,
  FolderLock,
  Home,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { MfaChallengeForm } from "@/components/auth/mfa-challenge-form";
import { BrandLogo } from "@/components/public/brand-logo";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BUSINESS_PLACEHOLDER } from "@/lib/mock-data/public-content";
import {
  ADMIN_APPLICATIONS_MOCK,
  ADMIN_UPCOMING_CONSULTATIONS_MOCK,
  type AdminApplicationMock,
} from "@/lib/mock-data/prototype-data";
import {
  bffClient,
  type BffAppointment,
  type BffCaseInternalDetail,
  type BffEnquiry,
  type BffExternalCalendarConnection,
  type BffInternalNote,
  type BffQueueStats,
  type BffTask,
  type BffWorkerSweepResponse,
} from "@/lib/bff-client";
import { formatDualTimezoneInstant } from "@/lib/utilities/timezone";
import { cn } from "@/lib/utilities/cn";

type AdminSection =
  | "dashboard"
  | "enquiries"
  | "applications"
  | "appointments"
  | "vault"
  | "audit"
  | "settings";

const SIDEBAR_ITEMS: {
  id: AdminSection;
  label: string;
  badge?: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "enquiries", label: "Enquiries", icon: Users },
  { id: "applications", label: "Applications & Cases", badge: "Demo", icon: FileText },
  { id: "appointments", label: "Appointments", icon: Calendar },
  { id: "vault", label: "Client Document Vault", icon: FolderLock },
  { id: "audit", label: "Audit Logs & Security", icon: ShieldCheck },
  { id: "settings", label: "Settings & Staff", icon: Settings },
];

export function AdminCommandCenterPrototype() {
  const { user, roles, isAuthenticated, isStaff, pendingMfa, logout, refreshUser } = useAuth();
  const [activeSection, setActiveSection] = useState<AdminSection>("dashboard");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [selectedApplication, setSelectedApplication] =
    useState<AdminApplicationMock>(ADMIN_APPLICATIONS_MOCK[0]);

  // Live WP10 State
  const [liveEnquiries, setLiveEnquiries] = useState<BffEnquiry[] | null>(null);
  const [liveCases, setLiveCases] = useState<BffCaseInternalDetail[] | null>(null);
  const [liveAppointments, setLiveAppointments] = useState<BffAppointment[] | null>(null);
  const [calendarConnections, setCalendarConnections] = useState<BffExternalCalendarConnection[] | null>(null);
  const [selectedCase, setSelectedCase] = useState<BffCaseInternalDetail | null>(null);
  const [caseNotes, setCaseNotes] = useState<BffInternalNote[]>([]);
  const [caseTasks, setCaseTasks] = useState<BffTask[]>([]);
  const [newNoteBody, setNewNoteBody] = useState("");
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [queueStats, setQueueStats] = useState<BffQueueStats | null>(null);
  const [sweepResult, setSweepResult] = useState<BffWorkerSweepResponse | null>(null);
  const [sweepLoading, setSweepLoading] = useState(false);

  const loadQueueStats = useCallback(() => {
    if (isAuthenticated && isStaff) {
      bffClient.getAdminJobStatus().then((res) => {
        if (res.data) setQueueStats(res.data);
      });
    }
  }, [isAuthenticated, isStaff]);

  const handleTriggerSweep = async () => {
    setSweepLoading(true);
    const res = await bffClient.triggerAdminJobSweep(20);
    setSweepLoading(false);
    if (res.data) {
      setSweepResult(res.data);
      loadQueueStats();
    }
  };

  const loadLiveCases = useCallback(() => {
    if (isAuthenticated && isStaff) {
      bffClient.getAdminCases().then((res) => {
        if (res.data) {
          setLiveCases(res.data);
          if (res.data.length > 0) {
            setSelectedCase((prev) => prev ?? res.data![0]);
          }
        }
      });
    }
  }, [isAuthenticated, isStaff]);

  const loadLiveEnquiries = useCallback(() => {
    if (isAuthenticated && isStaff) {
      bffClient.getAdminEnquiries().then((res) => {
        if (res.data) setLiveEnquiries(res.data);
      });
    }
  }, [isAuthenticated, isStaff]);

  const loadLiveAppointments = useCallback(() => {
    if (isAuthenticated && isStaff) {
      bffClient.getAdminAppointments().then((res) => {
        if (res.data) setLiveAppointments(res.data);
      });
      bffClient.getAdminCalendarSyncStatus().then((res) => {
        if (res.data) setCalendarConnections(res.data);
      });
    }
  }, [isAuthenticated, isStaff]);

  useEffect(() => {
    loadLiveCases();
    loadLiveEnquiries();
    loadLiveAppointments();
    loadQueueStats();
  }, [loadLiveCases, loadLiveEnquiries, loadLiveAppointments, loadQueueStats]);

  useEffect(() => {
    if (selectedCase) {
      bffClient.getCaseNotes(selectedCase.id).then((res) => {
        if (res.data) setCaseNotes(res.data);
      });
      bffClient.getCaseTasks(selectedCase.id).then((res) => {
        if (res.data) setCaseTasks(res.data);
      });
    }
  }, [selectedCase]);

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCase || !newNoteBody.trim()) return;
    const res = await bffClient.createCaseNote(selectedCase.id, { body: newNoteBody });
    if (res.data) {
      setCaseNotes((prev) => [res.data!, ...prev]);
      setNewNoteBody("");
      setActionNotice("Internal note securely recorded.");
      setTimeout(() => setActionNotice(null), 3000);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCase || !newTaskTitle.trim()) return;
    const res = await bffClient.createCaseTask(selectedCase.id, { title: newTaskTitle });
    if (res.data) {
      setCaseTasks((prev) => [res.data!, ...prev]);
      setNewTaskTitle("");
      setActionNotice("Task created.");
      setTimeout(() => setActionNotice(null), 3000);
    }
  };

  const filteredApplications = useMemo(() => {
    return ADMIN_APPLICATIONS_MOCK.filter((app) => {
      const matchesStatus =
        statusFilter === "All" || app.reviewStatus === statusFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        app.clientName.toLowerCase().includes(q) ||
        app.visaSubclass.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [searchQuery, statusFilter]);

  if (pendingMfa) {
    return (
      <div className="min-h-screen bg-[var(--hm-bg-canvas)] flex items-center justify-center p-4">
        <MfaChallengeForm onSuccess={() => refreshUser()} />
      </div>
    );
  }

  if (isAuthenticated && !isStaff) {
    return (
      <div className="min-h-screen bg-[var(--hm-bg-canvas)] flex items-center justify-center p-4">
        <Card className="max-w-md w-full bg-white p-6 text-center space-y-4 border-red-200 shadow-md">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="font-serif text-2xl font-bold text-[var(--hm-navy)]">
            403 Access Denied
          </h2>
          <p className="text-xs text-[var(--hm-ink-body)] leading-relaxed">
            Your account is signed in as an Applicant (<strong>{user?.email}</strong>). Staff or Administrator credentials and verified MFA are strictly required to access the Admin Command Center.
          </p>
          <div className="pt-2 flex flex-col gap-2">
            <Link
              href="/portal"
              className={cn(buttonVariants({ variant: "primary", size: "sm" }), "w-full")}
            >
              Go to Applicant Portal
            </Link>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => logout()}
              className="w-full text-xs text-red-700"
            >
              Sign Out
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--hm-bg-canvas)] lg:grid lg:grid-cols-12">
      {/* Dark Navy Sidebar (inspired by reference_ui/command center.jpeg + UIC-06) */}
      <aside className="flex flex-col justify-between bg-[var(--hm-navy)] p-5 text-white lg:col-span-3 xl:col-span-2">
        <div>
          <div className="border-b border-white/10 pb-4">
            <BrandLogo variant="light" />
            <p className="mt-1.5 text-[11px] uppercase tracking-wider text-[var(--hm-gold-soft)]">
              {isAuthenticated && isStaff ? "Staff Command Center" : "Admin Portal Prototype"}
            </p>
          </div>

          <nav aria-label="Admin Portal Navigation" className="mt-5 space-y-1">
            {SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex w-full items-center justify-between rounded-md px-3 py-2.5 text-left text-xs font-medium transition-colors",
                    active
                      ? "bg-white/15 text-white ring-1 ring-[var(--hm-gold)]/50"
                      : "text-slate-300 hover:bg-white/10 hover:text-white"
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge && (
                    <span className="rounded bg-[var(--hm-gold)]/20 px-1.5 py-0.5 text-[10px] text-[var(--hm-gold-soft)]">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="mt-8 border-t border-white/10 pt-4 space-y-2">
          {isAuthenticated ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => logout()}
              className="w-full text-xs text-red-300 hover:text-red-100 hover:bg-white/10"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </Button>
          ) : (
            <Link
              href="/login?redirect=/admin"
              className={cn(
                buttonVariants({ variant: "primary", size: "sm" }),
                "w-full text-xs"
              )}
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Staff Sign In</span>
            </Link>
          )}
          <Link
            href="/"
            className={cn(
              buttonVariants({ variant: "secondary", size: "sm" }),
              "w-full"
            )}
          >
            <Home className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Public Site</span>
          </Link>
        </div>
      </aside>

      {/* Main Command Center Content */}
      <div className="flex flex-col lg:col-span-9 xl:col-span-10">
        {/* Top Utility Header */}
        <header className="border-b border-[var(--hm-border-subtle)] bg-white px-4 py-3 sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="relative w-full max-w-sm">
              <Search
                className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--hm-ink-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Filter demo applications"
                placeholder="Search demo clients or visa subclass..."
                className="w-full rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] py-1.5 pl-9 pr-3 text-sm text-[var(--hm-navy)] focus:border-[var(--hm-navy)] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {isAuthenticated && isStaff && user ? (
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-emerald-100 text-emerald-800 font-semibold px-2.5 py-0.5 text-xs">
                    MFA Active · {roles.join(", ")}
                  </span>
                  <span className="text-xs font-semibold text-[var(--hm-navy)]">
                    {user.full_name}
                  </span>
                </div>
              ) : (
                <Badge variant="placeholder">Static Mock Prototype</Badge>
              )}
              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--hm-ink-body)]">
                <Bell className="h-4 w-4 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                <span>Alerts</span>
              </span>
              <div className="rounded-md border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] px-3 py-1 text-xs">
                <span className="font-semibold text-[var(--hm-navy)]">
                  {isAuthenticated && isStaff && user ? user.full_name : BUSINESS_PLACEHOLDER.leadConsultantName}
                </span>
                <span className="mx-1.5 text-[var(--hm-ink-muted)]">·</span>
                <span className="text-[var(--hm-ink-muted)]">
                  {BUSINESS_PLACEHOLDER.marnDisplay}
                </span>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 space-y-6 p-4 sm:p-8">
          {actionNotice && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>{actionNotice}</span>
            </div>
          )}

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-editorial text-2xl font-semibold text-[var(--hm-navy)] sm:text-3xl">
                Consultant Command Center
              </h1>
              <p className="text-sm text-[var(--hm-ink-muted)]">
                Operational workspace: {activeSection.toUpperCase()}
                {isAuthenticated && isStaff && ` · Signed in as ${user?.full_name}`}
              </p>
            </div>
          </div>

          {activeSection === "enquiries" ? (
            <div className="space-y-6">
              <Card className="bg-white">
                <CardHeader className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hm-border-subtle)]">
                  <div>
                    <CardTitle className="text-lg">
                      {isAuthenticated ? "Live Enquiries Queue" : "Public Enquiries (Demo)"}
                    </CardTitle>
                    <p className="text-xs text-[var(--hm-ink-muted)]">
                      Review incoming applicant inquiries, update intake workflow status, and convert verified inquiries into legal matter cases.
                    </p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={loadLiveEnquiries}>
                    Refresh Queue
                  </Button>
                </CardHeader>
                <CardContent className="overflow-x-auto p-0">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] text-[var(--hm-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Contact Name</th>
                        <th className="px-4 py-3 font-semibold">Email</th>
                        <th className="px-4 py-3 font-semibold">Category</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--hm-border-subtle)]">
                      {liveEnquiries && liveEnquiries.length > 0 ? (
                        liveEnquiries.map((enq) => (
                          <tr key={enq.id} className="hover:bg-[var(--hm-bg-subtle)]/70">
                            <td className="px-4 py-3 font-medium text-[var(--hm-navy)]">
                              {enq.full_name}
                            </td>
                            <td className="px-4 py-3">{enq.email_normalized}</td>
                            <td className="px-4 py-3">{enq.category}</td>
                            <td className="px-4 py-3">
                              <Badge variant={enq.status === "NEW" ? "gold" : "neutral"}>
                                {enq.status}
                              </Badge>
                            </td>
                            <td className="px-4 py-3 flex items-center gap-2">
                              {enq.status === "NEW" && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={async () => {
                                    await bffClient.updateEnquiryStatus(enq.id, {
                                      status: "UNDER_REVIEW",
                                    });
                                    loadLiveEnquiries();
                                    setActionNotice("Enquiry marked as UNDER_REVIEW.");
                                    setTimeout(() => setActionNotice(null), 3000);
                                  }}
                                >
                                  Review
                                </Button>
                              )}
                              {enq.status !== "CONVERTED_TO_APPLICANT" && enq.status !== "CLOSED" && (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  onClick={async () => {
                                    await bffClient.convertEnquiryToCase(enq.id, {
                                      visa_subclass_code: "189",
                                      title: `Matter for ${enq.full_name}`,
                                      initial_notes: `Converted from enquiry ${enq.category}.`,
                                    });
                                    loadLiveEnquiries();
                                    loadLiveCases();
                                    setActionNotice(`Enquiry converted to new Case.`);
                                    setTimeout(() => setActionNotice(null), 3000);
                                  }}
                                >
                                  Convert to Case
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="p-8 text-center text-xs text-[var(--hm-ink-muted)]">
                            {isAuthenticated
                              ? "No live enquiries currently in queue."
                              : "Sign in with staff credentials to view live applicant enquiries."}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </div>
          ) : activeSection === "appointments" ? (
            <div className="space-y-6">
              {/* Calendar Sync Status Card */}
              <Card className="bg-white">
                <CardHeader className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hm-border-subtle)]">
                  <div>
                    <CardTitle className="text-lg">Two-Way Calendar Sync & Outbox (ODR-002)</CardTitle>
                    <p className="text-xs text-[var(--hm-ink-muted)]">
                      Monitors external Google Calendar synchronization, fail-closed staleness checks, and automatic recreation on external deletion.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      const res = await bffClient.triggerAdminCalendarSync();
                      if (res.data) {
                        setActionNotice(`Sync complete: ${res.data.synced_connections} connections synced, ${res.data.recreated_events} external events recreated.`);
                        setTimeout(() => setActionNotice(null), 4000);
                        loadLiveAppointments();
                      }
                    }}
                  >
                    Trigger Sync Sweep
                  </Button>
                </CardHeader>
                <CardContent className="p-5">
                  {calendarConnections && calendarConnections.length > 0 ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {calendarConnections.map((conn) => (
                        <div
                          key={conn.id}
                          className="rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-3 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-[var(--hm-navy)]">{conn.provider}</span>
                            <Badge variant={conn.sync_status === "ACTIVE" ? "gold" : "neutral"}>
                              {conn.sync_status}
                            </Badge>
                          </div>
                          <p className="text-[var(--hm-ink-muted)]">Account: {conn.external_account_id}</p>
                          <p className="text-[var(--hm-ink-muted)]">Calendar: {conn.external_calendar_id}</p>
                          <p className="text-[var(--hm-ink-muted)]">
                            Last Synced: {conn.last_synced_at ? new Date(conn.last_synced_at).toUTCString() : "Never"}
                          </p>
                          {conn.consecutive_failures > 0 && (
                            <p className="font-medium text-rose-700">
                              Failures: {conn.consecutive_failures} · Error: {conn.last_error_code}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--hm-ink-muted)]">
                      No external calendar connections registered. In local test mode, mock calendar adapter is active.
                    </p>
                  )}
                </CardContent>
              </Card>

              {/* Appointments List */}
              <Card className="bg-white">
                <CardHeader className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hm-border-subtle)]">
                  <div>
                    <CardTitle className="text-lg">Authoritative Appointments Queue</CardTitle>
                    <p className="text-xs text-[var(--hm-ink-muted)]">
                      PostgreSQL-backed appointment engine with GiST exclusion double-booking prevention.
                    </p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={loadLiveAppointments}>
                    Refresh Appointments
                  </Button>
                </CardHeader>
                <CardContent className="overflow-x-auto p-0">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] text-[var(--hm-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Applicant</th>
                        <th className="px-4 py-3 font-semibold">Consultant</th>
                        <th className="px-4 py-3 font-semibold">Type</th>
                        <th className="px-4 py-3 font-semibold">Scheduled Time (UTC)</th>
                        <th className="px-4 py-3 font-semibold">Mode</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--hm-border-subtle)]">
                      {liveAppointments && liveAppointments.length > 0 ? (
                        liveAppointments.map((appt) => (
                          <tr key={appt.id} className="hover:bg-[var(--hm-bg-subtle)]">
                            <td className="px-4 py-3">
                              <p className="font-medium text-[var(--hm-navy)]">{appt.applicant_name || "Applicant"}</p>
                              <p className="text-[10px] text-[var(--hm-ink-muted)]">{appt.applicant_email}</p>
                            </td>
                            <td className="px-4 py-3 text-[var(--hm-ink-body)]">
                              {appt.consultant_name || "Assigned Consultant"}
                            </td>
                            <td className="px-4 py-3 text-[var(--hm-ink-body)]">
                              {appt.consultation_type_name || appt.consultation_type_code}
                            </td>
                            <td className="px-4 py-3 text-[var(--hm-ink-body)]">
                              {new Date(appt.starts_at).toUTCString()}
                            </td>
                            <td className="px-4 py-3 text-[var(--hm-ink-body)]">
                              {appt.meeting_mode.replace("_", " ")}
                            </td>
                            <td className="px-4 py-3">
                              <Badge
                                variant={
                                  appt.status === "CONFIRMED" ? "gold" : "neutral"
                                }
                              >
                                {appt.status}
                              </Badge>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={6} className="p-8 text-center text-xs text-[var(--hm-ink-muted)]">
                            {isAuthenticated ? "No appointments found in database." : "Sign in to inspect appointments."}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </div>
          ) : (
            <>
              {/* 4 KPI Cards */}
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Card className="bg-white p-5">
                  <p className="text-xs font-medium text-[var(--hm-ink-muted)]">
                    Total Applications (Demo)
                  </p>
                  <p className="mt-2 font-editorial text-3xl font-semibold text-[var(--hm-navy)]">
                    {liveCases ? liveCases.length : 142}
                  </p>
                  <p className="mt-1 text-xs text-emerald-700">
                    {liveCases ? "Live matter cases" : "Fictional sample KPI"}
                  </p>
                </Card>

                <Card className="bg-white p-5">
                  <p className="text-xs font-medium text-[var(--hm-ink-muted)]">
                    Pending Document Reviews
                  </p>
                  <p className="mt-2 font-editorial text-3xl font-semibold text-[var(--hm-navy)]">
                    28
                  </p>
                  <p className="mt-1 text-xs text-amber-700">Mock review queue</p>
                </Card>

                <Card className="bg-white p-5">
                  <p className="text-xs font-medium text-[var(--hm-ink-muted)]">
                    Scheduled Consultations
                  </p>
                  <p className="mt-2 font-editorial text-3xl font-semibold text-[var(--hm-navy)]">
                    14 This Week
                  </p>
                  <p className="mt-1 text-xs text-[var(--hm-ink-muted)]">
                    PKT / AEST (ADR-004 OPEN)
                  </p>
                </Card>

                <Card className="border-[var(--hm-gold-soft)] bg-white p-5">
                  <p className="text-xs font-medium text-[var(--hm-ink-muted)]">
                    Edge &amp; Security Target (ADR-015)
                  </p>
                  <p className="mt-2 font-editorial text-lg font-semibold text-emerald-800">
                    AWS CloudFront + WAF
                  </p>
                  <p className="mt-1 text-xs text-[var(--hm-ink-muted)]">
                    Planned in ap-southeast-2 (Not provisioned)
                  </p>
                </Card>
              </div>

              {/* WP13: Transactional Notification Outbox & Background Worker */}
              <Card className="bg-white">
                <CardHeader className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hm-border-subtle)] pb-3">
                  <div>
                    <CardTitle className="text-base font-semibold text-[var(--hm-navy)]">
                      Notification Outbox &amp; Background Worker Engine (HM-017)
                    </CardTitle>
                    <p className="text-xs text-[var(--hm-ink-muted)]">
                      PostgreSQL transactional outbox queue with SKIP LOCKED concurrency, exponential backoff retries, and local filesystem email previews.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={loadQueueStats}
                    >
                      Refresh Queue
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={sweepLoading}
                      onClick={handleTriggerSweep}
                    >
                      {sweepLoading ? "Running..." : "Trigger Worker Sweep"}
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="p-5 space-y-4">
                  {queueStats ? (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-3 text-xs space-y-1">
                        <span className="font-semibold text-[var(--hm-navy)]">Background Jobs</span>
                        <div className="grid grid-cols-2 gap-1 pt-1 text-[var(--hm-ink-muted)]">
                          <span>Queued: <strong className="text-[var(--hm-navy)]">{queueStats.jobs_queued}</strong></span>
                          <span>Sending: <strong className="text-[var(--hm-navy)]">{queueStats.jobs_sending}</strong></span>
                          <span>Sent: <strong className="text-emerald-700">{queueStats.jobs_sent}</strong></span>
                          <span>Dead Letter: <strong className="text-rose-700">{queueStats.jobs_dead_letter}</strong></span>
                        </div>
                      </div>
                      <div className="rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-3 text-xs space-y-1">
                        <span className="font-semibold text-[var(--hm-navy)]">Notifications Outbox</span>
                        <div className="grid grid-cols-2 gap-1 pt-1 text-[var(--hm-ink-muted)]">
                          <span>Queued: <strong className="text-[var(--hm-navy)]">{queueStats.notifications_queued}</strong></span>
                          <span>Sent: <strong className="text-emerald-700">{queueStats.notifications_sent}</strong></span>
                          <span>Failed: <strong className="text-rose-700">{queueStats.notifications_failed}</strong></span>
                        </div>
                      </div>
                      <div className="rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-3 text-xs space-y-1">
                        <span className="font-semibold text-[var(--hm-navy)]">Appointment Reminders</span>
                        <div className="grid grid-cols-2 gap-1 pt-1 text-[var(--hm-ink-muted)]">
                          <span>Queued: <strong className="text-[var(--hm-navy)]">{queueStats.reminders_queued}</strong></span>
                          <span>Sent: <strong className="text-emerald-700">{queueStats.reminders_sent}</strong></span>
                          <span>Cancelled: <strong className="text-slate-500">{queueStats.reminders_cancelled}</strong></span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--hm-ink-muted)]">
                      {isAuthenticated && isStaff ? "Loading queue metrics..." : "Sign in as staff to monitor background jobs."}
                    </p>
                  )}
                  {sweepResult && (
                    <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded p-2">
                      Sweep completed in {sweepResult.duration_seconds}s: {sweepResult.jobs_processed} email jobs and {sweepResult.reminders_processed} reminders processed.
                    </p>
                  )}
                </CardContent>
              </Card>

              {/* Live Cases Section if available */}
              {isAuthenticated && liveCases && liveCases.length > 0 && (
                <div className="space-y-4">
                  <Card className="bg-white">
                    <CardHeader className="flex flex-wrap items-center justify-between border-b border-[var(--hm-border-subtle)] pb-3">
                      <div>
                        <CardTitle className="text-base font-semibold text-[var(--hm-navy)]">
                          Active Legal Matters (Live PostgreSQL)
                        </CardTitle>
                        <p className="text-xs text-[var(--hm-ink-muted)]">
                          Full RBAC and Audit enforced. Internal notes and tasks are strictly partitioned.
                        </p>
                      </div>
                      <Button size="sm" variant="secondary" onClick={loadLiveCases}>
                        Refresh Matters
                      </Button>
                    </CardHeader>
                    <CardContent className="p-0">
                      <div className="divide-y divide-[var(--hm-border-subtle)]">
                        {liveCases.map((lc) => (
                          <div
                            key={lc.id}
                            onClick={() => setSelectedCase(lc)}
                            className={cn(
                              "cursor-pointer p-4 transition-colors hover:bg-[var(--hm-bg-subtle)]/70",
                              selectedCase?.id === lc.id && "bg-[var(--hm-gold-tint)]/40"
                            )}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-[var(--hm-navy)]">
                                {lc.case_reference} — Subclass {lc.visa_subclass_code}: {lc.title}
                              </span>
                              <div className="flex gap-1.5">
                                <Badge variant="neutral">Staff: {lc.internal_status}</Badge>
                                <Badge variant="gold">Client: {lc.client_visible_status}</Badge>
                              </div>
                            </div>
                            <p className="mt-1 text-xs text-[var(--hm-ink-muted)]">
                              Applicant: {lc.applicant_name || lc.applicant_email} · Assigned:{" "}
                              {lc.consultant_name || "Unassigned"}
                            </p>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>

                  {/* Selected Live Case Inspector: Notes & Tasks */}
                  {selectedCase && (
                    <div className="grid gap-6 md:grid-cols-2">
                      <Card className="bg-white">
                        <CardHeader className="border-b border-[var(--hm-border-subtle)] pb-3">
                          <CardTitle className="flex items-center gap-2 text-sm text-[var(--hm-navy)]">
                            <Lock className="h-4 w-4 text-[var(--hm-gold-deep)]" />
                            <span>Confidential Internal Notes ({selectedCase.case_reference})</span>
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3 pt-3">
                          <form onSubmit={handleCreateNote} className="space-y-2">
                            <textarea
                              value={newNoteBody}
                              onChange={(e) => setNewNoteBody(e.target.value)}
                              placeholder="Write confidential internal note..."
                              rows={2}
                              className="w-full rounded-md border border-[var(--hm-border-subtle)] p-2 text-xs focus:outline-none"
                            />
                            <Button size="sm" variant="primary" type="submit">
                              <Plus className="mr-1 h-3 w-3" /> Add Internal Note
                            </Button>
                          </form>
                          <div className="max-h-60 overflow-y-auto space-y-2 pt-2">
                            {caseNotes.length === 0 ? (
                              <p className="text-xs text-[var(--hm-ink-muted)]">No internal notes yet.</p>
                            ) : (
                              caseNotes.map((n) => (
                                <div
                                  key={n.id}
                                  className="rounded border border-amber-200 bg-amber-50/70 p-2 text-xs"
                                >
                                  <div className="flex items-center justify-between text-[10px] text-amber-900 font-medium">
                                    <span>{n.author_name || "Staff"}</span>
                                    <span>{new Date(n.created_at).toLocaleDateString()}</span>
                                  </div>
                                  <p className="mt-1 text-amber-950">{n.body}</p>
                                </div>
                              ))
                            )}
                          </div>
                        </CardContent>
                      </Card>

                      <Card className="bg-white">
                        <CardHeader className="border-b border-[var(--hm-border-subtle)] pb-3">
                          <CardTitle className="text-sm text-[var(--hm-navy)]">
                            Case Tasks ({selectedCase.case_reference})
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3 pt-3">
                          <form onSubmit={handleCreateTask} className="flex gap-2">
                            <input
                              type="text"
                              value={newTaskTitle}
                              onChange={(e) => setNewTaskTitle(e.target.value)}
                              placeholder="New task title..."
                              className="flex-1 rounded-md border border-[var(--hm-border-subtle)] px-2 py-1 text-xs focus:outline-none"
                            />
                            <Button size="sm" variant="secondary" type="submit">
                              Add Task
                            </Button>
                          </form>
                          <div className="max-h-60 overflow-y-auto space-y-2 pt-2">
                            {caseTasks.length === 0 ? (
                              <p className="text-xs text-[var(--hm-ink-muted)]">No tasks created yet.</p>
                            ) : (
                              caseTasks.map((t) => (
                                <div
                                  key={t.id}
                                  className="flex items-center justify-between rounded border border-[var(--hm-border-subtle)] p-2 text-xs"
                                >
                                  <div>
                                    <p className="font-medium text-[var(--hm-navy)]">{t.title}</p>
                                    <span className="text-[10px] text-[var(--hm-ink-muted)]">
                                      Priority: {t.priority}
                                    </span>
                                  </div>
                                  <Badge variant={t.status === "DONE" ? "gold" : "neutral"}>
                                    {t.status}
                                  </Badge>
                                </div>
                              ))
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    </div>
                  )}
                </div>
              )}

          <div className="grid gap-6 xl:grid-cols-12">
            {/* Applications Table + RBAC Internal Note vs Client Message Inspector */}
            <div className="space-y-6 xl:col-span-8">
              <Card className="bg-white">
                <CardHeader className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hm-border-subtle)]">
                  <CardTitle className="text-lg">
                    Recent Visa Applications &amp; Documents (Fictional)
                  </CardTitle>
                  <div className="flex flex-wrap gap-1.5">
                    {["All", "Pending Review", "Verified", "Incomplete", "Approved"].map(
                      (status) => (
                        <Button
                          key={status}
                          size="sm"
                          variant={statusFilter === status ? "primary" : "secondary"}
                          onClick={() => setStatusFilter(status)}
                        >
                          {status}
                        </Button>
                      )
                    )}
                  </div>
                </CardHeader>
                <CardContent className="overflow-x-auto p-0">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] text-[var(--hm-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Client Name</th>
                        <th className="px-4 py-3 font-semibold">Visa Subclass</th>
                        <th className="px-4 py-3 font-semibold">Submitted</th>
                        <th className="px-4 py-3 font-semibold">Documents</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 font-semibold">Inspect</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--hm-border-subtle)]">
                      {filteredApplications.map((app) => (
                        <tr
                          key={app.id}
                          className={cn(
                            "hover:bg-[var(--hm-bg-subtle)]/70",
                            selectedApplication.id === app.id &&
                              "bg-[var(--hm-gold-tint)]/40"
                          )}
                        >
                          <td className="px-4 py-3 font-medium text-[var(--hm-navy)]">
                            {app.clientName}
                          </td>
                          <td className="px-4 py-3">{app.visaSubclass}</td>
                          <td className="px-4 py-3 text-[var(--hm-ink-muted)]">
                            {app.submittedLabel}
                          </td>
                          <td className="px-4 py-3">{app.documentsProgress}</td>
                          <td className="px-4 py-3">
                            <Badge variant="neutral">{app.reviewStatus}</Badge>
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => setSelectedApplication(app)}
                              className="font-semibold text-[var(--hm-navy)] underline"
                            >
                              View Split
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>

              {/* Demonstrates strict separation of internal_notes vs applicant-visible messages */}
              <Card className="border-[var(--hm-gold-soft)] bg-white">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Lock className="h-4 w-4 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                    <span>
                      RBAC Data Separation Preview — {selectedApplication.clientName}
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs">
                    <p className="font-semibold text-amber-950">
                      Staff Internal Note (`internal_notes`)
                    </p>
                    <p className="mt-1.5 leading-relaxed text-amber-900">
                      {selectedApplication.internalStaffNote}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-4 text-xs">
                    <p className="font-semibold text-[var(--hm-navy)]">
                      Applicant-Visible Message (`messages` · Status:{" "}
                      {selectedApplication.clientVisibleStatus})
                    </p>
                    <p className="mt-1.5 leading-relaxed text-[var(--hm-ink-body)]">
                      {selectedApplication.clientVisibleMessage}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Upcoming Consultations Today */}
            <div className="xl:col-span-4">
              <Card className="bg-white">
                <CardHeader className="border-b border-[var(--hm-border-subtle)]">
                  <CardTitle className="text-lg">
                    Upcoming Consultations (Demo)
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 p-5">
                  {ADMIN_UPCOMING_CONSULTATIONS_MOCK.map((con) => {
                    const tz = formatDualTimezoneInstant(new Date(con.utcIso));
                    return (
                      <div
                        key={con.id}
                        className="rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-3.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--hm-navy)]">
                            {tz.karachiTime} {tz.karachiZone}
                          </span>
                          <span className="text-[11px] text-[var(--hm-ink-muted)]">
                            {tz.melbourneTime} {tz.melbourneZone}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm font-semibold text-[var(--hm-navy)]">
                          {con.clientName}
                        </p>
                        <p className="text-[var(--hm-ink-body)]">{con.topic}</p>
                        <p className="mt-1 text-[11px] text-[var(--hm-ink-muted)]">
                          {con.modeLabel} · {con.prepNote}
                        </p>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            </div>
          </div>
            </>
          )}
        </main>

        <footer className="border-t border-[var(--hm-border-subtle)] bg-white px-4 py-3 text-center text-xs text-[var(--hm-ink-muted)]">
          Admin UI Prototype · Static Mock Data · Target AWS Region: Sydney
          (`ap-southeast-2`, not provisioned) · RBAC &amp; Audit Architecture
          Ready
        </footer>
      </div>
    </div>
  );
}
