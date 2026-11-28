"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Calendar,
  FileText,
  FolderLock,
  Home,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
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
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-editorial text-2xl font-semibold text-[var(--hm-navy)] sm:text-3xl">
                Consultant Command Center
              </h1>
              <p className="text-sm text-[var(--hm-ink-muted)]">
                Visual prototype using fictional case, booking, and security
                state (Section: {activeSection}).
              </p>
            </div>
          </div>

          {/* 4 KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="bg-white p-5">
              <p className="text-xs font-medium text-[var(--hm-ink-muted)]">
                Total Applications (Demo)
              </p>
              <p className="mt-2 font-editorial text-3xl font-semibold text-[var(--hm-navy)]">
                142
              </p>
              <p className="mt-1 text-xs text-emerald-700">Fictional sample KPI</p>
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
