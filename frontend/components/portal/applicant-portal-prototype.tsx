"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Briefcase,
  Calendar,
  FileCheck2,
  Home,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  MessageSquare,
  Shield,
  User,
} from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import {
  bffClient,
  type BffApplicantEnquiry,
  type BffAppointment,
  type BffCaseClientDetail,
  type BffDocument,
  type BffNotification,
} from "@/lib/bff-client";
import { BrandLogo } from "@/components/public/brand-logo";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  PORTAL_CASES_MOCK,
  PORTAL_DEMO_APPLICANT,
  PORTAL_DOCUMENTS_MOCK,
} from "@/lib/mock-data/prototype-data";
import { formatDualTimezoneInstant } from "@/lib/utilities/timezone";
import { cn } from "@/lib/utilities/cn";

type PortalTab =
  | "dashboard"
  | "cases"
  | "documents"
  | "appointments"
  | "messages"
  | "profile"
  | "security";

const PORTAL_NAV: { id: PortalTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "cases", label: "My Cases", icon: Briefcase },
  { id: "documents", label: "Document Vault", icon: FileCheck2 },
  { id: "appointments", label: "Appointments", icon: Calendar },
  { id: "messages", label: "Messages", icon: MessageSquare },
  { id: "profile", label: "Profile", icon: User },
  { id: "security", label: "Security", icon: Shield },
];

export function ApplicantPortalPrototype() {
  const { user, isAuthenticated, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<PortalTab>("dashboard");
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [liveCases, setLiveCases] = useState<BffCaseClientDetail[] | null>(null);
  const [liveEnquiries, setLiveEnquiries] = useState<BffApplicantEnquiry[] | null>(null);
  const [liveDocuments, setLiveDocuments] = useState<BffDocument[] | null>(null);
  const [liveAppointments, setLiveAppointments] = useState<BffAppointment[] | null>(null);
  const [liveNotifications, setLiveNotifications] = useState<BffNotification[] | null>(null);
  const [apptActionError, setApptActionError] = useState<string | null>(null);
  const [apptActionSuccess, setApptActionSuccess] = useState<string | null>(null);
  const [uploadCategory, setUploadCategory] = useState<string>("IDENTITY");
  const [uploadCaseId, setUploadCaseId] = useState<string>("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadLoading, setUploadLoading] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  const fetchLiveDocuments = () => {
    if (!isAuthenticated) return;
    bffClient.getApplicantDocuments().then((res) => {
      if (res.data) setLiveDocuments(res.data);
    });
  };

  const loadLiveAppointments = () => {
    if (!isAuthenticated) return;
    bffClient.getApplicantAppointments().then((res) => {
      if (res.data) setLiveAppointments(res.data);
    });
  };

  const handleCancelAppointment = async (appointmentId: string) => {
    setApptActionError(null);
    setApptActionSuccess(null);
    const res = await bffClient.cancelApplicantAppointment(appointmentId, {
      reason: "Cancelled by applicant via portal",
    });
    if (res.error) {
      setApptActionError(res.error.detail || "Unable to cancel appointment.");
    } else {
      setApptActionSuccess("Appointment cancelled successfully.");
      loadLiveAppointments();
    }
  };

  const loadLiveNotifications = async () => {
    const res = await bffClient.getApplicantNotifications();
    if (res.data) setLiveNotifications(res.data);
  };

  const handleMarkNotificationRead = async (notifId: string) => {
    const res = await bffClient.markNotificationRead(notifId);
    if (!res.error) {
      loadLiveNotifications();
    }
  };

  useEffect(() => {
    if (!isAuthenticated) return;
    let isMounted = true;
    void Promise.all([
      bffClient.getApplicantCases(),
      bffClient.getApplicantEnquiries(),
      bffClient.getApplicantDocuments(),
      bffClient.getApplicantAppointments(),
      bffClient.getApplicantNotifications(),
    ]).then(([casesRes, enqRes, docsRes, apptRes, notifRes]) => {
      if (!isMounted) return;
      if (casesRes.data) setLiveCases(casesRes.data);
      if (enqRes.data) setLiveEnquiries(enqRes.data);
      if (docsRes.data) setLiveDocuments(docsRes.data);
      if (apptRes.data) setLiveAppointments(apptRes.data);
      if (notifRes.data) setLiveNotifications(notifRes.data);
    });
    return () => {
      isMounted = false;
    };
  }, [isAuthenticated]);

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) {
      setUploadError("Please select a file to upload.");
      return;
    }
    setUploadLoading(true);
    setUploadError(null);
    setUploadSuccess(null);

    const formData = new FormData();
    formData.append("file", uploadFile);
    formData.append("category", uploadCategory);
    if (uploadCaseId) {
      formData.append("case_id", uploadCaseId);
    }

    const res = await bffClient.uploadApplicantDocument(formData);
    setUploadLoading(false);

    if (res.error) {
      setUploadError(res.error.detail || "Upload validation failed.");
    } else {
      setUploadSuccess(`Document "${uploadFile.name}" uploaded, scanned, and secured successfully.`);
      setUploadFile(null);
      fetchLiveDocuments();
    }
  };

  const effectiveCases = isAuthenticated ? liveCases : null;
  const effectiveEnquiries = isAuthenticated ? liveEnquiries : null;

  const nextAppt = formatDualTimezoneInstant(new Date("2026-12-14T06:30:00Z"));
  const displayName = isAuthenticated && user ? user.full_name : PORTAL_DEMO_APPLICANT.fullName;
  const displayEmail = isAuthenticated && user ? user.email : PORTAL_DEMO_APPLICANT.email;

  return (
    <div className="min-h-screen bg-[var(--hm-bg-canvas)]">
      {/* Prototype Isolation / Session Banner */}
      {isAuthenticated && user ? (
        <div className="border-b border-emerald-600 bg-emerald-800 px-4 py-2 text-center text-xs text-white">
          <strong>Authenticated Applicant Portal</strong> · Active Session ({user.email}) · BFF &amp; RBAC Enforced
        </div>
      ) : (
        <div className="border-b border-[var(--hm-border-subtle)] bg-[var(--hm-navy)] px-4 py-2 text-center text-xs text-[#E8DFCE]">
          <strong>Applicant Portal Preview</strong> · Fictional Demo Mode ·{" "}
          <Link href="/login?redirect=/portal" className="underline font-semibold text-[var(--hm-gold-soft)] hover:text-white">
            Sign In
          </Link>{" "}
          to access your live portal data
        </div>
      )}

      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12 lg:px-8">
        {/* Sidebar Navigation */}
        <aside className="lg:col-span-3">
          <Card className="bg-white p-4">
            <div className="border-b border-[var(--hm-border-subtle)] pb-4">
              <BrandLogo />
              <p className="mt-2 text-xs font-medium text-[var(--hm-ink-muted)]">
                {isAuthenticated ? "Applicant Portal (Live)" : "Applicant Portal (Demo)"}
              </p>
            </div>

            <nav aria-label="Applicant Portal Navigation" className="mt-4 space-y-1">
              {PORTAL_NAV.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors",
                      active
                        ? "bg-[var(--hm-navy)] text-white"
                        : "text-[var(--hm-ink-body)] hover:bg-[var(--hm-bg-subtle)]"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="mt-6 border-t border-[var(--hm-border-subtle)] pt-4 space-y-2">
              {isAuthenticated ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => logout()}
                  className="w-full text-xs text-red-700 hover:bg-red-50"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </Button>
              ) : (
                <Link
                  href="/login?redirect=/portal"
                  className={cn(buttonVariants({ variant: "primary", size: "sm" }), "w-full text-xs")}
                >
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign In</span>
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
                <span>Public Website</span>
              </Link>
            </div>
          </Card>
        </aside>

        {/* Main Portal Workspace */}
        <main className="space-y-6 lg:col-span-9">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <Badge variant={isAuthenticated ? "gold" : "placeholder"}>
                {isAuthenticated ? "Authenticated Session · Ownership Isolated" : "Static Prototype · Client-Visible Scope Only"}
              </Badge>
              <h1 className="mt-2 font-editorial text-2xl font-semibold text-[var(--hm-navy)] sm:text-3xl">
                Welcome, {displayName}
              </h1>
              <p className="text-xs text-[var(--hm-ink-muted)]">
                {isAuthenticated && user
                  ? `Account: ${displayEmail} · Status: ${user.status}`
                  : `Timezone Preference: ${PORTAL_DEMO_APPLICANT.preferredTimezone} · Fictional Demo`}
              </p>
            </div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--hm-border-subtle)] bg-white px-3.5 py-1.5 text-xs text-[var(--hm-navy)]">
              <Bell className="h-3.5 w-3.5 text-[var(--hm-gold-deep)]" aria-hidden="true" />
              <span>1 Pending Document Request</span>
            </div>
          </div>

          {activeTab === "dashboard" && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-3">
                <Card className="bg-white p-5">
                  <p className="text-xs font-medium text-[var(--hm-ink-muted)]">
                    Active Matter Status
                  </p>
                  <p className="mt-2 font-editorial text-xl font-semibold text-[var(--hm-navy)]">
                    Action Required
                  </p>
                  <p className="mt-1 text-xs text-amber-800">
                    1 requested document pending upload
                  </p>
                </Card>

                <Card className="bg-white p-5">
                  <p className="text-xs font-medium text-[var(--hm-ink-muted)]">
                    Next Consultation (Mock)
                  </p>
                  <p className="mt-2 font-editorial text-xl font-semibold text-[var(--hm-navy)]">
                    {nextAppt.karachiTime} PKT
                  </p>
                  <p className="mt-1 text-xs text-[var(--hm-ink-muted)]">
                    14 Dec 2026 · {nextAppt.melbourneTime} {nextAppt.melbourneZone}
                  </p>
                </Card>

                <Card className="bg-white p-5">
                  <p className="text-xs font-medium text-[var(--hm-ink-muted)]">
                    Vault Documents
                  </p>
                  <p className="mt-2 font-editorial text-xl font-semibold text-[var(--hm-navy)]">
                    2 / 3 Clean
                  </p>
                  <p className="mt-1 text-xs text-emerald-800">
                    S3 Private Vault (Prototype)
                  </p>
                </Card>
              </div>

              <Card className="bg-white">
                <CardHeader>
                  <CardTitle className="text-lg">
                    Client-Visible Case Milestones
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {PORTAL_CASES_MOCK.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-col justify-between gap-3 rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-4 sm:flex-row sm:items-center"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[var(--hm-gold-deep)]">
                            {c.caseReference}
                          </span>
                          <Badge variant="gold">{c.clientVisibleStatus}</Badge>
                        </div>
                        <p className="mt-1 text-sm font-semibold text-[var(--hm-navy)]">
                          {c.visaTitle}
                        </p>
                        <p className="mt-1 text-xs text-[var(--hm-ink-body)]">
                          Next step: {c.nextMilestone}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setActiveTab("documents")}
                      >
                        Open Documents
                      </Button>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          )}

          {activeTab === "cases" && (
            <div className="space-y-6">
              <Card className="bg-white">
                <CardHeader>
                  <CardTitle className="text-lg">
                    {isAuthenticated ? "My Active Cases (Live)" : "My Migration Cases (Demo)"}
                  </CardTitle>
                  <p className="text-xs text-[var(--hm-ink-muted)]">
                    Only client-approved statuses are visible here. Staff internal
                    notes are stored separately and never serialized to applicant
                    APIs (docs/06 §6).
                  </p>
                </CardHeader>
                <CardContent className="space-y-3">
                  {isAuthenticated && effectiveCases && effectiveCases.length > 0 ? (
                    effectiveCases.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-lg border border-[var(--hm-border-subtle)] p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--hm-navy)]">
                            {c.case_reference} — Subclass {c.visa_subclass_code}: {c.title}
                          </span>
                          <Badge variant="gold">{c.client_visible_status}</Badge>
                        </div>
                        {c.events && c.events.length > 0 && (
                          <div className="mt-2 space-y-1.5 border-t border-[var(--hm-border-subtle)] pt-2">
                            <p className="text-[11px] font-semibold text-[var(--hm-ink-muted)]">
                              Activity History:
                            </p>
                            {c.events.map((ev) => (
                              <div
                                key={ev.id}
                                className="flex items-center justify-between text-xs text-[var(--hm-ink-body)]"
                              >
                                <span>{ev.summary}</span>
                                <span className="text-[10px] text-[var(--hm-ink-muted)]">
                                  {new Date(ev.created_at).toLocaleDateString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  ) : isAuthenticated && effectiveCases && effectiveCases.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[var(--hm-border-subtle)] p-8 text-center text-xs text-[var(--hm-ink-muted)]">
                      No active cases registered yet. If you have submitted an enquiry or assessment, your case will appear here once processed by our team.
                    </div>
                  ) : (
                    PORTAL_CASES_MOCK.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-lg border border-[var(--hm-border-subtle)] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--hm-navy)]">
                            {c.caseReference} — {c.visaTitle}
                          </span>
                          <Badge variant="gold">{c.clientVisibleStatus}</Badge>
                        </div>
                        <p className="mt-2 text-xs text-[var(--hm-ink-body)]">
                          Updated {c.lastUpdated} · {c.nextMilestone}
                        </p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              {/* Live Enquiries Section for Authenticated Applicants */}
              {isAuthenticated && effectiveEnquiries && effectiveEnquiries.length > 0 && (
                <Card className="bg-white">
                  <CardHeader>
                    <CardTitle className="text-base text-[var(--hm-navy)]">
                      My Submitted Enquiries
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {effectiveEnquiries.map((enq) => (
                      <div
                        key={enq.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-3 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-[var(--hm-navy)]">
                            {enq.category}
                          </span>
                          <p className="mt-0.5 text-xs text-[var(--hm-ink-muted)] line-clamp-1">
                            {enq.message}
                          </p>
                        </div>
                        <Badge variant="neutral">{enq.status}</Badge>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          {activeTab === "documents" && (
            <Card className="bg-white">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-lg">
                      Private Document Vault
                    </CardTitle>
                    <p className="text-xs text-[var(--hm-ink-muted)]">
                      Secure private vault with signature validation and malware scanning.
                    </p>
                  </div>
                  {isAuthenticated && (
                    <Badge variant="gold">WP11 Local Vault Active</Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-6">
                {isAuthenticated && (
                  <form
                    onSubmit={handleUploadSubmit}
                    className="rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-4 space-y-4"
                  >
                    <h4 className="text-sm font-semibold text-[var(--hm-navy)]">
                      Upload New Document
                    </h4>

                    {uploadError && (
                      <div className="rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-700">
                        {uploadError}
                      </div>
                    )}
                    {uploadSuccess && (
                      <div className="rounded-md border border-emerald-200 bg-emerald-50 p-2 text-xs text-emerald-800">
                        {uploadSuccess}
                      </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label className="block text-xs font-medium text-[var(--hm-ink-muted)]">
                          Category
                        </label>
                        <select
                          className="mt-1 w-full rounded border border-gray-300 bg-white px-2 py-1.5 text-xs text-[var(--hm-ink-body)]"
                          value={uploadCategory}
                          onChange={(e) => setUploadCategory(e.target.value)}
                        >
                          <option value="IDENTITY">Identity (Passport/ID)</option>
                          <option value="EDUCATION">Education / Degree</option>
                          <option value="EMPLOYMENT">Employment Reference</option>
                          <option value="ENGLISH">English Language Test</option>
                          <option value="FINANCIAL">Financial / Bank Record</option>
                          <option value="FAMILY">Family Record</option>
                          <option value="IMMIGRATION">Immigration Document</option>
                          <option value="OTHER">Other Evidence</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[var(--hm-ink-muted)]">
                          Associated Case (Optional)
                        </label>
                        <select
                          className="mt-1 w-full rounded border border-gray-300 bg-white px-2 py-1.5 text-xs text-[var(--hm-ink-body)]"
                          value={uploadCaseId}
                          onChange={(e) => setUploadCaseId(e.target.value)}
                        >
                          <option value="">No Case Linkage</option>
                          {liveCases?.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.case_reference} ({c.title})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[var(--hm-ink-muted)]">
                          Select File (.pdf, .png, .jpg, .docx)
                        </label>
                        <input
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg,.docx"
                          className="mt-1 w-full text-xs text-[var(--hm-ink-body)] file:mr-2 file:rounded file:border-0 file:bg-[var(--hm-navy)] file:px-2 file:py-1 file:text-xs file:font-semibold file:text-white"
                          onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <Button
                        type="submit"
                        size="sm"
                        variant="primary"
                        disabled={uploadLoading || !uploadFile}
                      >
                        {uploadLoading ? "Uploading & Scanning..." : "Upload Document"}
                      </Button>
                    </div>
                  </form>
                )}

                {uploadNotice && (
                  <div
                    role="status"
                    className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
                  >
                    {uploadNotice}
                  </div>
                )}

                <div className="space-y-3">
                  {isAuthenticated && liveDocuments ? (
                    liveDocuments.length === 0 ? (
                      <p className="py-4 text-center text-xs text-[var(--hm-ink-muted)]">
                        No documents uploaded yet. Use the form above to upload evidence.
                      </p>
                    ) : (
                      liveDocuments.map((doc) => (
                        <div
                          key={doc.id}
                          className="flex flex-col justify-between gap-3 rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-4 sm:flex-row sm:items-center"
                        >
                          <div>
                            <p className="text-sm font-semibold text-[var(--hm-navy)]">
                              {doc.original_filename}
                            </p>
                            <p className="mt-0.5 text-xs text-[var(--hm-ink-muted)]">
                              Category: {doc.document_category} · Size: {(doc.file_size / 1024).toFixed(1)} KB · Uploaded{" "}
                              {new Date(doc.created_at).toLocaleDateString()}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant={doc.scan_status === "CLEAN" ? "gold" : "placeholder"}
                            >
                              Scan: {doc.scan_status}
                            </Badge>
                            <Badge variant="neutral">Status: {doc.document_status}</Badge>
                            {doc.document_status === "AVAILABLE" ? (
                              <a
                                href={`/api/applicant/documents/${doc.id}/download`}
                                download={doc.original_filename}
                                className={cn(
                                  buttonVariants({ variant: "secondary", size: "sm" }),
                                  "text-xs"
                                )}
                              >
                                Download
                              </a>
                            ) : (
                              <span className="text-xs text-[var(--hm-ink-muted)]">
                                Quarantined
                              </span>
                            )}
                          </div>
                        </div>
                      ))
                    )
                  ) : (
                    PORTAL_DOCUMENTS_MOCK.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex flex-col justify-between gap-3 rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-4 sm:flex-row sm:items-center"
                      >
                        <div>
                          <p className="text-sm font-semibold text-[var(--hm-navy)]">
                            {doc.title}
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--hm-ink-muted)]">
                            Category: {doc.category} · Updated {doc.updatedAt}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="neutral">Request: {doc.requestStatus}</Badge>
                          <Badge
                            variant={doc.scanStatus === "CLEAN" ? "gold" : "placeholder"}
                          >
                            Scan: {doc.scanStatus}
                          </Badge>
                          {doc.requestStatus === "REQUESTED" && (
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() =>
                                setUploadNotice(
                                  "Authenticated S3 presigned uploads and ClamAV scanning are disabled in this prototype build (ADR-016). Upload disabled."
                                )
                              }
                            >
                              Upload Preview
                            </Button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {activeTab === "appointments" && (
            <Card className="bg-white">
              <CardHeader className="flex flex-row items-center justify-between border-b border-[var(--hm-border-subtle)] pb-4">
                <div>
                  <CardTitle className="text-lg">
                    {isAuthenticated ? "My Consultations" : "Scheduled Consultations (Mock)"}
                  </CardTitle>
                  <p className="mt-1 text-xs text-[var(--hm-ink-muted)]">
                    Authoritative PostgreSQL appointment scheduling with dual timezone conversion and Meet links.
                  </p>
                </div>
                {isAuthenticated && (
                  <Button size="sm" variant="secondary" onClick={loadLiveAppointments}>
                    Refresh
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-4 pt-4 text-sm text-[var(--hm-ink-body)]">
                {apptActionError && (
                  <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                    {apptActionError}
                  </div>
                )}
                {apptActionSuccess && (
                  <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                    {apptActionSuccess}
                  </div>
                )}

                {isAuthenticated && liveAppointments ? (
                  liveAppointments.length === 0 ? (
                    <div className="rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-6 text-center text-xs text-[var(--hm-ink-muted)]">
                      No appointments booked yet. Use the consultation booking flow to schedule your session.
                    </div>
                  ) : (
                    liveAppointments.map((appt) => (
                      <div
                        key={appt.id}
                        className="rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--hm-navy)]">
                            {appt.consultation_type_name || "Migration Consultation"}
                          </span>
                          <Badge
                            variant={
                              appt.status === "CONFIRMED" ? "gold" : "neutral"
                            }
                          >
                            {appt.status}
                          </Badge>
                        </div>
                        <div className="mt-2 text-xs space-y-1">
                          <p>
                            <strong>Scheduled:</strong> {new Date(appt.starts_at).toUTCString()} (UTC)
                          </p>
                          <p className="text-[var(--hm-ink-muted)]">
                            Applicant TZ: {appt.applicant_timezone} · Consultant TZ: {appt.consultant_timezone}
                          </p>
                          {appt.consultant_name && (
                            <p className="text-[var(--hm-ink-muted)]">
                              Assigned Consultant: {appt.consultant_name}
                            </p>
                          )}
                          <p className="text-[var(--hm-ink-muted)]">
                            Mode: {appt.meeting_mode.replace("_", " ")}
                          </p>
                          {appt.meeting_details?.join_url && (
                            <p className="pt-1">
                              <a
                                href={appt.meeting_details.join_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 font-medium text-emerald-700 hover:underline"
                              >
                                Join Google Meet Conference &rarr;
                              </a>
                            </p>
                          )}
                        </div>
                        {appt.status === "CONFIRMED" && (
                          <div className="mt-4 flex items-center gap-2 border-t border-[var(--hm-border-subtle)] pt-3">
                            <Button
                              size="sm"
                              variant="secondary"
                              className="border-rose-300 text-rose-700 hover:bg-rose-50"
                              onClick={() => handleCancelAppointment(appt.id)}
                            >
                              Cancel Appointment
                            </Button>
                            <span className="text-[11px] text-[var(--hm-ink-muted)]">
                              (Subject to 24h notice rule)
                            </span>
                          </div>
                        )}
                      </div>
                    ))
                  )
                ) : (
                  <div className="rounded-lg border border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--hm-navy)]">
                        Initial Strategy Follow-Up (Demo)
                      </span>
                      <Badge variant="gold">CONFIRMED (MOCK)</Badge>
                    </div>
                    <p className="mt-2 text-xs">
                      {nextAppt.karachiTime} PKT / {nextAppt.melbourneTime} {nextAppt.melbourneZone} ({nextAppt.dayShiftLabel}) · Online Video
                    </p>
                    <p className="mt-2 text-xs text-[var(--hm-ink-muted)]">
                      Dual timezone scheduling engine ready.
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {activeTab === "messages" && (
            <Card className="bg-white">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <CardTitle className="text-lg">
                    Communications &amp; Notifications
                  </CardTitle>
                  <p className="text-xs text-[var(--hm-ink-muted)]">
                    Official transactional notifications and verified practice correspondence.
                  </p>
                </div>
                {liveNotifications && (
                  <Badge variant="neutral" className="text-xs">
                    {liveNotifications.filter((n) => !n.read_at).length} Unread
                  </Badge>
                )}
              </CardHeader>
              <CardContent className="space-y-3 pt-2">
                {liveNotifications && liveNotifications.length > 0 ? (
                  liveNotifications.map((n) => (
                    <div
                      key={n.id}
                      className={cn(
                        "rounded-lg border p-4 text-sm transition-colors",
                        n.read_at
                          ? "border-[var(--hm-border-subtle)] bg-white text-[var(--hm-ink-muted)]"
                          : "border-[var(--hm-gold-soft)] bg-[var(--hm-gold-soft)]/10 text-[var(--hm-ink-body)]"
                      )}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={n.status === "SENT" ? "gold" : "neutral"}
                            className="text-[10px] px-1.5 py-0.5"
                          >
                            {n.status}
                          </Badge>
                          <span className="font-semibold text-[var(--hm-navy)]">
                            {n.template_code.replace(/_/g, " ")}
                          </span>
                        </div>
                        <span>
                          {new Date(n.created_at).toLocaleDateString("en-AU", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <p className="mt-2 text-sm font-medium text-[var(--hm-ink-body)]">
                        {n.subject || "Notification from HAMZ Migration"}
                      </p>
                      <div className="mt-3 flex items-center justify-between text-xs text-[var(--hm-ink-muted)]">
                        <span>Channel: {n.channel}</span>
                        {!n.read_at ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => handleMarkNotificationRead(n.id)}
                          >
                            Mark as Read
                          </Button>
                        ) : (
                          <span className="text-[11px] text-emerald-700">Read</span>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="rounded-lg border border-dashed border-[var(--hm-border-subtle)] p-8 text-center text-xs text-[var(--hm-ink-muted)]">
                    No notifications or messages in your inbox yet.
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {activeTab === "profile" && (
            <Card className="bg-white">
              <CardHeader>
                <CardTitle className="text-lg">
                  Applicant Profile (Fictional Demo)
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <span className="text-xs text-[var(--hm-ink-muted)]">Name</span>
                  <p className="font-medium text-[var(--hm-navy)]">
                    {PORTAL_DEMO_APPLICANT.fullName}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-[var(--hm-ink-muted)]">Email</span>
                  <p className="font-medium text-[var(--hm-navy)]">
                    {PORTAL_DEMO_APPLICANT.email}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-[var(--hm-ink-muted)]">Location</span>
                  <p className="font-medium text-[var(--hm-navy)]">
                    {PORTAL_DEMO_APPLICANT.location}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-[var(--hm-ink-muted)]">IANA Timezone</span>
                  <p className="font-medium text-[var(--hm-navy)]">
                    {PORTAL_DEMO_APPLICANT.preferredTimezone}
                  </p>
                </div>
              </CardContent>
            </Card>
          )}

          {activeTab === "security" && (
            <Card className="bg-white">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Lock className="h-4 w-4 text-[var(--hm-gold-deep)]" aria-hidden="true" />
                  <span>Portal Session &amp; Privacy Architecture</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs leading-relaxed text-[var(--hm-ink-body)]">
                <p>
                  • Authentication uses Next.js same-origin BFF with HttpOnly,
                  Secure cookies and CSRF protection (ADR-011) — zero tokens in
                  browser localStorage.
                </p>
                <p>
                  • Resource ownership (`applicant_id`) is enforced server-side
                  for every case, appointment, and document download (docs/06).
                </p>
              </CardContent>
            </Card>
          )}
        </main>
      </div>
    </div>
  );
}
