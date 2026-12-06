import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// Mocks: auth context, router and the BFF client. Synthetic data only.
// ---------------------------------------------------------------------------

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => mockPath.current,
}));
const mockPath = { current: "/portal" };

type AuthShape = {
  user: { id: string; email: string; full_name: string; phone: null; status: string; created_at: string } | null;
  roles: string[];
  permissions: string[];
  isLoading: boolean;
  isAuthenticated: boolean;
  pendingMfa: boolean;
  isStaff: boolean;
};
const auth: { current: AuthShape } = { current: anonymous() };

vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({
    ...auth.current,
    session: null,
    csrfToken: null,
    hasPermission: (p: string) => auth.current.permissions.includes(p),
    login: vi.fn(),
    verifyMfa: vi.fn(),
    logout: vi.fn(async () => undefined),
    refreshUser: vi.fn(async () => undefined),
    bootstrapCsrf: vi.fn(async () => null),
  }),
}));

const ok = <T,>(data: T) => Promise.resolve({ data, error: null });

const client = vi.hoisted(() => ({
  getApplicantCases: vi.fn(),
  getApplicantEnquiries: vi.fn(),
  getApplicantDocuments: vi.fn(),
  getApplicantDocumentRequests: vi.fn(),
  getApplicantAppointments: vi.fn(),
  getApplicantNotifications: vi.fn(),
  getApplicantProfile: vi.fn(),
  uploadApplicantDocument: vi.fn(),
  cancelApplicantAppointment: vi.fn(),
  getAdminStaff: vi.fn(),
  getAdminEnquiries: vi.fn(),
  getAdminCases: vi.fn(),
  getAdminCase: vi.fn(),
  getCaseNotes: vi.fn(),
  getCaseTasks: vi.fn(),
  getAdminDocuments: vi.fn(),
  getAdminDocumentRequests: vi.fn(),
  getAdminAppointments: vi.fn(),
  getMyAvailability: vi.fn(),
  getMyBlackouts: vi.fn(),
  convertEnquiryToCase: vi.fn(),
  updateCaseStatus: vi.fn(),
  reviewDocumentRequest: vi.fn(),
  getAdminCalendarSyncStatus: vi.fn(),
  getApplicantUnreadMessageCount: vi.fn(),
  getApplicantMessages: vi.fn(),
  sendApplicantMessage: vi.fn(),
  markApplicantMessagesRead: vi.fn(),
  getAdminMessageThreads: vi.fn(),
  getAdminCaseMessages: vi.fn(),
  sendAdminCaseMessage: vi.fn(),
  markAdminCaseMessagesRead: vi.fn(),
  getAdminEnquiryAssessment: vi.fn(),
  markNotificationRead: vi.fn(),
  revokeAllSessions: vi.fn(),
  updateEnquiryStatus: vi.fn(),
  updateTask: vi.fn(),
}));

vi.mock("@/lib/bff-client", () => ({ bffClient: client }));

import { ApplicantPortal } from "@/components/portal/applicant-portal";
import { StaffWorkspace } from "@/components/admin/staff-workspace";
import { formatStatus } from "@/lib/utilities/format";
import { precheckUpload } from "@/lib/utilities/documents";

function anonymous(): AuthShape {
  return {
    user: null,
    roles: [],
    permissions: [],
    isLoading: false,
    isAuthenticated: false,
    pendingMfa: false,
    isStaff: false,
  };
}

function signedIn(roles: string[], permissions: string[], isStaff: boolean): AuthShape {
  return {
    user: {
      id: "u-1",
      email: "synthetic.user@example.invalid",
      full_name: "Synthetic User",
      phone: null,
      status: "ACTIVE",
      created_at: "2026-11-01T00:00:00Z",
    },
    roles,
    permissions,
    isLoading: false,
    isAuthenticated: true,
    pendingMfa: false,
    isStaff,
  };
}

const APPLICANT_PERMS = [
  "applicant:read",
  "case:read",
  "document:read",
  "document:upload",
  "appointment:read",
  "message:read",
  "message:send",
];
const CONSULTANT_PERMS = [
  "enquiry:read",
  "enquiry:manage",
  "enquiry:convert",
  "case:read",
  "case:manage",
  "case:publish_client_status",
  "internal_note:read",
  "internal_note:manage",
  "message:read",
  "message:send",
  "task:read",
  "task:manage",
  "document:read",
  "document:request",
  "document:review",
  "document:download",
  "appointment:read",
  "appointment:manage",
];

const REQUEST = {
  id: "req-1",
  applicant_id: "app-1",
  case_id: "case-1",
  requested_by_user_id: "staff-1",
  category: "IDENTITY",
  title: "Passport bio page",
  instructions: "Colour scan of the photo page.",
  status: "REQUESTED",
  due_at: null,
  rejection_reason: null,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};

const CLIENT_CASE = {
  id: "case-1",
  case_reference: "HM-2026-0001",
  visa_subclass_code: "189",
  title: "Skilled Independent",
  client_visible_status: "IN_REVIEW",
  created_at: "2026-11-20T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  events: [],
};

function stubPortal() {
  client.getApplicantCases.mockImplementation(() => ok([CLIENT_CASE]));
  client.getApplicantEnquiries.mockImplementation(() => ok([]));
  client.getApplicantDocuments.mockImplementation(() => ok([]));
  client.getApplicantDocumentRequests.mockImplementation(() => ok([REQUEST]));
  client.getApplicantAppointments.mockImplementation(() =>
    ok([
      {
        id: "appt-1",
        consultation_type_id: "ct-1",
        consultation_type_name: "Initial Consultation",
        status: "CONFIRMED",
        starts_at: new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString(),
        ends_at: new Date(Date.now() + 5 * 24 * 3600 * 1000 + 1800 * 1000).toISOString(),
        applicant_timezone: "Asia/Karachi",
        consultant_timezone: "Australia/Melbourne",
        meeting_mode: "ONLINE_VIDEO",
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    ])
  );
  client.getApplicantNotifications.mockImplementation(() => ok([]));
  client.getApplicantUnreadMessageCount.mockImplementation(() => ok({ unread_count: 1 }));
  client.getApplicantMessages.mockImplementation(() => ok([STAFF_MESSAGE]));
  client.markApplicantMessagesRead.mockImplementation(() => ok({ marked_read: 1 }));
}

const STAFF_MESSAGE = {
  id: "msg-1",
  case_id: "case-1",
  sender_role: "STAFF",
  sender_name: "Synthetic Consultant",
  body: "Please confirm your employment dates.",
  created_at: "2026-12-03T00:00:00Z",
  read_by_applicant_at: null,
  read_by_staff_at: "2026-12-03T00:00:00Z",
};

const APPLICANT_MESSAGE = {
  id: "msg-2",
  case_id: "case-1",
  sender_role: "APPLICANT",
  sender_name: "Synthetic User",
  body: "I worked there from 2019 to 2024.",
  created_at: "2026-12-03T01:00:00Z",
  read_by_applicant_at: "2026-12-03T01:00:00Z",
  read_by_staff_at: null,
};

beforeEach(() => {
  // Workspace sections live in the URL; start every test on a clean one.
  window.history.replaceState(null, "", "/");
  vi.clearAllMocks();
  auth.current = anonymous();
  mockPath.current = "/portal";
});

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

describe("workspace utilities", () => {
  it("formats enum values for display", () => {
    expect(formatStatus("UNDER_PROFESSIONAL_REVIEW")).toBe("Under professional review");
    expect(formatStatus(null)).toBe("—");
  });

  it("pre-checks uploads by extension, emptiness and size", () => {
    expect(precheckUpload(null)).toMatch(/choose a file/i);
    expect(precheckUpload(new File(["x"], "malware.exe"))).toMatch(/only pdf/i);
    expect(precheckUpload(new File([], "empty.pdf"))).toMatch(/empty/i);
    expect(precheckUpload(new File(["%PDF-1.4"], "passport.PDF"))).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Applicant portal
// ---------------------------------------------------------------------------

describe("ApplicantPortal", () => {
  it("sends signed-out visitors to the login page with a safe return path", async () => {
    render(<ApplicantPortal />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login?redirect=%2Fportal"));
    expect(client.getApplicantCases).not.toHaveBeenCalled();
  });

  it("refuses staff accounts that have no applicant role", () => {
    auth.current = signedIn(["consultant"], CONSULTANT_PERMS, true);
    render(<ApplicantPortal />);
    expect(screen.getByRole("heading", { name: /access denied/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /staff workspace/i })).toHaveAttribute("href", "/admin");
    expect(client.getApplicantCases).not.toHaveBeenCalled();
  });

  it("shows the applicant's own live data and flags requested documents", async () => {
    auth.current = signedIn(["applicant"], APPLICANT_PERMS, false);
    stubPortal();
    render(<ApplicantPortal />);

    expect(await screen.findByText("HM-2026-0001")).toBeInTheDocument();
    expect(screen.getByText(/welcome, synthetic user/i)).toBeInTheDocument();
    expect(screen.getByText("In review")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /what we need from you/i })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^documents/i })
    ).toHaveAccessibleName(/1 requested/);
    expect(
      screen.getByRole("link", { name: /^messages/i })
    ).toHaveAccessibleName(/1 unread/);
    expect(screen.queryByText(/internal note/i)).toBeNull();
    expect(screen.queryByText(/fictional|demo|mock/i)).toBeNull();
  });

  it("uploads a file against a document request", async () => {
    auth.current = signedIn(["applicant"], APPLICANT_PERMS, false);
    stubPortal();
    client.uploadApplicantDocument.mockImplementation(() => ok({ id: "doc-1" }));
    render(<ApplicantPortal />);

    fireEvent.click(await screen.findByRole("link", { name: /^documents/i }));
    fireEvent.click(await screen.findByRole("button", { name: /upload for this request/i }));

    const input = screen.getByLabelText(/file \(pdf/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "virus.exe")] } });
    fireEvent.click(screen.getByRole("button", { name: /^upload$/i }));
    expect(await screen.findByText(/only pdf, png, jpg or docx/i)).toBeInTheDocument();
    expect(client.uploadApplicantDocument).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { files: [new File(["%PDF-1.4"], "passport.pdf")] } });
    fireEvent.click(screen.getByRole("button", { name: /^upload$/i }));

    await waitFor(() => expect(client.uploadApplicantDocument).toHaveBeenCalledTimes(1));
    const form = client.uploadApplicantDocument.mock.calls[0][0] as FormData;
    expect(form.get("document_request_id")).toBe("req-1");
    expect(form.get("category")).toBe("IDENTITY");
    expect(form.get("case_id")).toBe("case-1");
    expect(await screen.findByText(/uploaded\. we will review it shortly/i)).toBeInTheDocument();
  });

  it("requires a reason before cancelling an appointment", async () => {
    auth.current = signedIn(["applicant"], APPLICANT_PERMS, false);
    stubPortal();
    client.cancelApplicantAppointment.mockImplementation(() => ok({ id: "appt-1", status: "CANCELLED" }));
    render(<ApplicantPortal />);

    fireEvent.click(await screen.findByRole("link", { name: /^appointments/i }));
    fireEvent.click(await screen.findByRole("button", { name: /^cancel$/i }));
    const confirm = screen.getByRole("button", { name: /confirm cancellation/i });
    expect(confirm).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/reason for cancelling/i), { target: { value: "Travel clash" } });
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(client.cancelApplicantAppointment).toHaveBeenCalledWith("appt-1", { reason: "Travel clash" })
    );
  });
});

// ---------------------------------------------------------------------------
// Staff workspace
// ---------------------------------------------------------------------------

const INTERNAL_CASE = {
  id: "case-1",
  case_reference: "HM-2026-0001",
  applicant_id: "app-1",
  applicant_name: "Synthetic Applicant",
  applicant_email: "synthetic.applicant@example.invalid",
  assigned_consultant_id: "u-1",
  consultant_name: "Synthetic User",
  visa_subclass_code: "189",
  title: "Skilled Independent",
  internal_status: "INITIAL_REVIEW",
  client_visible_status: "RECEIVED",
  legal_hold: false,
  created_at: "2026-11-20T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  events: [],
};

function stubStaff() {
  client.getAdminStaff.mockImplementation(() =>
    ok([{ id: "u-1", full_name: "Synthetic User", roles: ["consultant"] }])
  );
  client.getAdminEnquiries.mockImplementation(() =>
    ok([
      {
        id: "enq-1",
        enquiry_type: "CONTACT",
        status: "NEW",
        full_name: "Synthetic Prospect",
        email_normalized: "synthetic.prospect@example.invalid",
        preferred_contact_method: "EMAIL",
        category: "SKILLED_MIGRATION",
        message: "Asking about subclass 189.",
        created_at: "2026-12-02T00:00:00Z",
        updated_at: "2026-12-02T00:00:00Z",
      },
    ])
  );
  client.getAdminCases.mockImplementation(() => ok([INTERNAL_CASE]));
  client.getAdminMessageThreads.mockImplementation(() =>
    ok([
      {
        case_id: "case-1",
        case_reference: "HM-2026-0001",
        applicant_name: "Synthetic Applicant",
        last_message_at: "2026-12-03T01:00:00Z",
        unread_count: 1,
      },
    ])
  );
  client.getAdminCaseMessages.mockImplementation(() => ok([STAFF_MESSAGE, APPLICANT_MESSAGE]));
  client.markAdminCaseMessagesRead.mockImplementation(() => ok({ marked_read: 1 }));
  client.getAdminCase.mockImplementation(() => ok(INTERNAL_CASE));
  client.getCaseNotes.mockImplementation(() =>
    ok([
      {
        id: "note-1",
        applicant_id: "app-1",
        author_user_id: "u-1",
        author_name: "Synthetic User",
        body: "Check employment gap before lodging.",
        is_pinned: true,
        created_at: "2026-12-02T00:00:00Z",
        updated_at: "2026-12-02T00:00:00Z",
      },
    ])
  );
  client.getCaseTasks.mockImplementation(() => ok([]));
  client.getAdminDocuments.mockImplementation(() => ok([]));
  client.getAdminDocumentRequests.mockImplementation(() => ok([{ ...REQUEST, status: "RECEIVED" }]));
  client.getAdminAppointments.mockImplementation(() => ok([]));
  client.getMyAvailability.mockImplementation(() => ok([]));
  client.getMyBlackouts.mockImplementation(() => ok([]));
  client.getAdminCalendarSyncStatus.mockImplementation(() => ok([]));
}

describe("StaffWorkspace", () => {
  it("refuses applicant accounts", () => {
    mockPath.current = "/admin";
    auth.current = signedIn(["applicant"], APPLICANT_PERMS, false);
    render(<StaffWorkspace />);
    expect(screen.getByRole("heading", { name: /access denied/i })).toBeInTheDocument();
    expect(client.getAdminCases).not.toHaveBeenCalled();
  });

  it("hides audit & operations from consultants without audit permission", async () => {
    auth.current = signedIn(["consultant"], CONSULTANT_PERMS, true);
    stubStaff();
    render(<StaffWorkspace />);
    const nav = screen.getByRole("navigation", { name: /staff workspace navigation/i });
    expect(within(nav).getByRole("link", { name: /cases/i })).toHaveAttribute("href", "/admin?section=cases");
    expect(within(nav).queryByRole("link", { name: /audit/i })).toBeNull();
    expect(await screen.findByRole("heading", { name: /documents awaiting review/i })).toBeInTheDocument();
  });

  it("converts an enquiry into a case assigned to a consultant", async () => {
    auth.current = signedIn(["consultant"], CONSULTANT_PERMS, true);
    stubStaff();
    client.convertEnquiryToCase.mockImplementation(() => ok({ ...INTERNAL_CASE, id: "case-9", case_reference: "HM-2026-0009" }));
    render(<StaffWorkspace />);

    fireEvent.click(screen.getByRole("link", { name: /^enquiries$/i }));
    fireEvent.click(await screen.findByRole("button", { name: /synthetic prospect/i }));
    fireEvent.click(screen.getByRole("button", { name: /open a case/i }));
    fireEvent.change(screen.getByLabelText(/visa subclass/i), { target: { value: "189" } });
    fireEvent.change(screen.getByLabelText(/case title/i), { target: { value: "Skilled Independent" } });
    fireEvent.change(screen.getByLabelText(/assign consultant/i), { target: { value: "u-1" } });
    fireEvent.click(screen.getByRole("button", { name: /^open case$/i }));

    await waitFor(() =>
      expect(client.convertEnquiryToCase).toHaveBeenCalledWith("enq-1", {
        visa_subclass_code: "189",
        title: "Skilled Independent",
        assigned_consultant_id: "u-1",
        initial_notes: null,
      })
    );
    // Lands on the new case.
    await waitFor(() => expect(client.getAdminCase).toHaveBeenCalledWith("case-9"));
  });

  it("labels internal notes as staff-only and keeps status updates private by default", async () => {
    auth.current = signedIn(["consultant"], CONSULTANT_PERMS, true);
    stubStaff();
    client.updateCaseStatus.mockImplementation(() => ok(INTERNAL_CASE));
    render(<StaffWorkspace />);

    fireEvent.click(screen.getByRole("link", { name: /^cases$/i }));
    fireEvent.click(await screen.findByRole("link", { name: "HM-2026-0001" }));

    expect(await screen.findByText("Check employment gap before lodging.")).toBeInTheDocument();
    expect(screen.getByText(/staff only\. never shown to the client/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^internal status$/i), { target: { value: "DOCUMENTS_REQUESTED" } });
    fireEvent.change(screen.getByLabelText(/summary of the change/i), { target: { value: "Requested passport" } });
    fireEvent.click(screen.getByRole("button", { name: /save status/i }));

    await waitFor(() =>
      expect(client.updateCaseStatus).toHaveBeenCalledWith("case-1", {
        internal_status: "DOCUMENTS_REQUESTED",
        client_visible_status: null,
        summary: "Requested passport",
        is_client_visible: false,
      })
    );
  });

  it("requires a reason before sending a document back to the client", async () => {
    auth.current = signedIn(["consultant"], CONSULTANT_PERMS, true);
    stubStaff();
    client.reviewDocumentRequest.mockImplementation(() => ok({ ...REQUEST, status: "REJECTED" }));
    render(<StaffWorkspace />);

    fireEvent.click(screen.getByRole("link", { name: /^documents$/i }));
    fireEvent.click(await screen.findByRole("button", { name: /reject/i }));
    const send = screen.getByRole("button", { name: /send back to client/i });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/reason \(shown to the client\)/i), {
      target: { value: "Photo page is cropped." },
    });
    fireEvent.click(send);
    await waitFor(() =>
      expect(client.reviewDocumentRequest).toHaveBeenCalledWith("req-1", {
        decision: "REJECTED",
        rejection_reason: "Photo page is cropped.",
      })
    );
  });

  it("shows the client inbox and keeps client messages separate from internal notes", async () => {
    auth.current = signedIn(["consultant"], CONSULTANT_PERMS, true);
    stubStaff();
    client.sendAdminCaseMessage.mockImplementation(() => ok({ ...STAFF_MESSAGE, id: "msg-3" }));
    render(<StaffWorkspace />);

    fireEvent.click(screen.getByRole("link", { name: /^messages/i }));
    fireEvent.click(await screen.findByRole("button", { name: /synthetic applicant/i }));

    expect(await screen.findByText("I worked there from 2019 to 2024.")).toBeInTheDocument();
    expect(screen.getByText(/visible to the client\. use internal notes/i)).toBeInTheDocument();
    // Applicant's unread message is marked read once displayed.
    await waitFor(() => expect(client.markAdminCaseMessagesRead).toHaveBeenCalledWith("case-1"));

    // Internal notes remain in their own staff-only panel.
    const note = await screen.findByText("Check employment gap before lodging.");
    expect(note.closest("ol[aria-label='Messages']")).toBeNull();

    fireEvent.change(screen.getByLabelText(/write a message/i), { target: { value: "Thanks, noted." } });
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));
    await waitFor(() => expect(client.sendAdminCaseMessage).toHaveBeenCalledWith("case-1", "Thanks, noted."));
  });
});

describe("Portal messaging", () => {
  it("lets the applicant read and reply on their case", async () => {
    auth.current = signedIn(["applicant"], APPLICANT_PERMS, false);
    stubPortal();
    client.sendApplicantMessage.mockImplementation(() => ok(APPLICANT_MESSAGE));
    render(<ApplicantPortal />);

    expect(await screen.findByText(/1 unread message from your agent/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^read$/i }));

    expect(await screen.findByText("Please confirm your employment dates.")).toBeInTheDocument();
    await waitFor(() => expect(client.markApplicantMessagesRead).toHaveBeenCalledWith("case-1"));

    const send = screen.getByRole("button", { name: /send message/i });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/write a message/i), {
      target: { value: "I worked there from 2019 to 2024." },
    });
    fireEvent.click(send);
    await waitFor(() =>
      expect(client.sendApplicantMessage).toHaveBeenCalledWith("case-1", "I worked there from 2019 to 2024.")
    );
  });
});

// ---------------------------------------------------------------------------
// Workspace navigation and portal overview (HM-033 phase 3)
// ---------------------------------------------------------------------------

describe("Workspace navigation", () => {
  it("opens the section named in the URL, and Back returns to the previous one", async () => {
    auth.current = signedIn(["applicant"], APPLICANT_PERMS, false);
    stubPortal();
    window.history.replaceState(null, "", "/portal?section=documents");
    render(<ApplicantPortal />);

    expect(await screen.findByRole("heading", { level: 1, name: "Documents" })).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: /client portal navigation/i });
    expect(within(nav).getByRole("link", { name: /^documents/i })).toHaveAttribute("aria-current", "page");

    fireEvent.click(within(nav).getByRole("link", { name: /^appointments/i }));
    expect(window.location.search).toBe("?section=appointments");
    const heading = await screen.findByRole("heading", { level: 1, name: "Appointments" });
    // Focus moves to the new section's heading.
    await waitFor(() => expect(heading).toHaveFocus());

    window.history.back();
    expect(await screen.findByRole("heading", { level: 1, name: "Documents" })).toBeInTheDocument();
  });

  it("ignores an unknown section and shows the overview", async () => {
    auth.current = signedIn(["applicant"], APPLICANT_PERMS, false);
    stubPortal();
    window.history.replaceState(null, "", "/portal?section=../../admin");
    render(<ApplicantPortal />);
    expect(await screen.findByRole("heading", { level: 1, name: /welcome/i })).toBeInTheDocument();
  });

  it("keeps staff out of sections they may not open, even from the URL", async () => {
    auth.current = signedIn(["consultant"], CONSULTANT_PERMS, true);
    stubStaff();
    window.history.replaceState(null, "", "/admin?section=operations");
    render(<StaffWorkspace />);
    expect(screen.queryByRole("heading", { level: 1, name: /audit/i })).toBeNull();
    expect(await screen.findByRole("heading", { name: /documents awaiting review/i })).toBeInTheDocument();
  });

  it("opens the small-screen menu as a dialog that closes with Escape", async () => {
    auth.current = signedIn(["applicant"], APPLICANT_PERMS, false);
    stubPortal();
    render(<ApplicantPortal />);
    const menuButton = await screen.findByRole("button", { name: "Open menu" });
    fireEvent.click(menuButton);
    const drawer = screen.getByRole("dialog", { name: /client portal menu/i });
    expect(within(drawer).getByRole("link", { name: /^messages/i })).toBeInTheDocument();

    fireEvent(drawer, new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(menuButton).toHaveFocus();
  });

  it("has a skip link to the main content", async () => {
    auth.current = signedIn(["applicant"], APPLICANT_PERMS, false);
    stubPortal();
    render(<ApplicantPortal />);
    expect(await screen.findByRole("link", { name: "Skip to main content" })).toHaveAttribute("href", "#workspace-main");
    expect(screen.getByRole("main")).toHaveAttribute("id", "workspace-main");
  });
});

describe("Portal overview", () => {
  it("answers where things stand, what is needed, what happened and what is next", async () => {
    auth.current = signedIn(["applicant"], APPLICANT_PERMS, false);
    stubPortal();
    client.getApplicantCases.mockImplementation(() =>
      ok([
        {
          ...CLIENT_CASE,
          client_visible_status: "ACTION_REQUIRED",
          events: [
            { id: "e-1", summary: "We sent your skills assessment.", is_client_visible: true, created_at: "2026-12-01T00:00:00Z" },
            { id: "e-2", summary: "Internal: check employer letter.", is_client_visible: false, created_at: "2026-12-02T00:00:00Z" },
          ],
        },
      ])
    );
    render(<ApplicantPortal />);

    const todo = await screen.findByRole("region", { name: /what we need from you/i });
    expect(within(todo).getByText(REQUEST.title, { selector: "span.font-semibold" })).toBeInTheDocument();
    expect(within(todo).getByRole("button", { name: new RegExp(`upload ${REQUEST.title}`, "i") })).toBeInTheDocument();

    const status = screen.getByRole("region", { name: /where things stand/i });
    expect(within(status).getByText("Action needed")).toBeInTheDocument();
    expect(within(status).getByText(/we need something from you/i)).toBeInTheDocument();
    expect(within(status).getByText(/what happens next/i)).toBeInTheDocument();
    expect(within(status).getByText(/general guidance/i)).toBeInTheDocument();
    const progress = within(status).getByRole("list", { name: "Case progress" });
    expect(within(progress).getByText(/current, action needed/)).toBeInTheDocument();

    const updates = screen.getByRole("region", { name: /recent updates/i });
    expect(within(updates).getByText("We sent your skills assessment.")).toBeInTheDocument();
    // Staff-only events never reach the applicant.
    expect(screen.queryByText(/internal: check employer letter/i)).toBeNull();
  });
});

describe("Portal notifications and account", () => {
  const NOTE = (id: string, template: string, read = false) => ({
    id,
    user_id: "u-1",
    channel: "EMAIL",
    template_code: template,
    subject: `Subject ${id}`,
    status: "SENT",
    read_at: read ? "2026-12-03T00:00:00Z" : null,
    created_at: "2026-12-02T00:00:00Z",
  });

  it("marks every unread notification as read and links each to its section", async () => {
    auth.current = signedIn(["applicant"], APPLICANT_PERMS, false);
    stubPortal();
    client.getApplicantNotifications.mockImplementation(() =>
      ok([NOTE("n-1", "DOCUMENT_REQUESTED"), NOTE("n-2", "APPOINTMENT_CONFIRMATION"), NOTE("n-3", "NEW_MESSAGE", true)])
    );
    client.markNotificationRead.mockImplementation(() => ok({}));
    window.history.replaceState(null, "", "/portal?section=notifications");
    render(<ApplicantPortal />);

    expect(await screen.findByRole("button", { name: /mark as read.*subject n-1/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    await waitFor(() => expect(client.markNotificationRead).toHaveBeenCalledTimes(2));
    expect(client.markNotificationRead).toHaveBeenCalledWith("n-1");
    expect(client.markNotificationRead).toHaveBeenCalledWith("n-2");
    expect(await screen.findByText("Marked 2 notifications as read.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "View documents" }));
    expect(window.location.search).toBe("?section=documents");
  });

  it("asks before signing out of every device", async () => {
    auth.current = signedIn(["applicant"], APPLICANT_PERMS, false);
    stubPortal();
    client.getApplicantProfile.mockImplementation(() =>
      ok({ full_name: "Synthetic User", email: "s@example.invalid", preferred_timezone: "Asia/Karachi", status: "ACTIVE" })
    );
    client.revokeAllSessions.mockImplementation(() => ok({}));
    window.history.replaceState(null, "", "/portal?section=account");
    render(<ApplicantPortal />);

    fireEvent.click(await screen.findByRole("button", { name: "Sign out of all devices" }));
    const dialog = screen.getByRole("dialog", { name: "Sign out of all devices?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Go back" }));
    expect(client.revokeAllSessions).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Sign out of all devices" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Sign out everywhere" }));
    await waitFor(() => expect(client.revokeAllSessions).toHaveBeenCalledTimes(1));
  });
});

// ---------------------------------------------------------------------------
// Staff lists and confirmations (HM-033 phase 4)
// ---------------------------------------------------------------------------

const caseRow = (n: number) => ({
  ...INTERNAL_CASE,
  id: `case-${n}`,
  case_reference: `HM-2026-${String(n).padStart(4, "0")}`,
  applicant_name: `Synthetic Applicant ${n}`,
});

describe("Staff lists and confirmations", () => {
  beforeEach(() => {
    auth.current = signedIn(["consultant"], CONSULTANT_PERMS, true);
    stubStaff();
  });

  it("pages cases 25 at a time and filters by what the client sees", async () => {
    // One more row than a page means there is a next page.
    client.getAdminCases.mockImplementation((params?: { offset?: number }) =>
      ok(params?.offset ? [caseRow(26)] : Array.from({ length: 26 }, (_, i) => caseRow(i + 1)))
    );
    window.history.replaceState(null, "", "/admin?section=cases");
    render(<StaffWorkspace />);

    const table = await screen.findByRole("table", { name: /cases/i });
    expect(within(table).getAllByRole("row")).toHaveLength(26); // header + 25
    expect(client.getAdminCases).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 26, offset: 0 }));
    const pages = screen.getByRole("navigation", { name: /cases pages/i });
    expect(within(pages).getByText("Showing 1–25")).toBeInTheDocument();
    expect(within(pages).getByRole("button", { name: /previous page/i })).toBeDisabled();

    fireEvent.click(within(pages).getByRole("button", { name: /next page/i }));
    await waitFor(() =>
      expect(client.getAdminCases).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 26, offset: 25 }))
    );
    expect(await screen.findByText("Showing 26–26")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /next page/i })).toBeDisabled();

    // A new filter starts again from the first page.
    fireEvent.change(screen.getByLabelText(/^client sees$/i), { target: { value: "ACTION_REQUIRED" } });
    await waitFor(() =>
      expect(client.getAdminCases).toHaveBeenLastCalledWith(
        expect.objectContaining({ client_visible_status: "ACTION_REQUIRED", offset: 0 })
      )
    );
  });

  it("sorts the page by a column and reports the order", async () => {
    client.getAdminCases.mockImplementation(() => ok([caseRow(2), caseRow(1)]));
    window.history.replaceState(null, "", "/admin?section=cases");
    render(<StaffWorkspace />);

    const table = await screen.findByRole("table", { name: /cases/i });
    const header = within(table).getByRole("columnheader", { name: /^case/i });
    expect(header).not.toHaveAttribute("aria-sort");
    fireEvent.click(within(header).getByRole("button"));
    expect(header).toHaveAttribute("aria-sort", "ascending");
    const refs = within(table).getAllByRole("rowheader").map((th) => th.textContent);
    expect(refs[0]).toContain("HM-2026-0001");
    fireEvent.click(within(header).getByRole("button"));
    expect(header).toHaveAttribute("aria-sort", "descending");
  });

  it("opens a case from a real link, puts it in the URL and focuses its title", async () => {
    window.history.replaceState(null, "", "/admin?section=cases");
    render(<StaffWorkspace />);

    const link = await screen.findByRole("link", { name: "HM-2026-0001" });
    expect(link).toHaveAttribute("href", "/admin?section=cases&case=case-1");
    fireEvent.click(link);
    const title = await screen.findByRole("heading", { level: 1, name: /skilled independent/i });
    await waitFor(() => expect(title).toHaveFocus());
    expect(window.location.search).toBe("?section=cases&case=case-1");

    fireEvent.click(screen.getByRole("link", { name: /all cases/i }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: /^cases$/i })).toHaveFocus());
  });

  it("asks before accepting a document, and offers the uploaded file", async () => {
    client.getAdminDocuments.mockImplementation(() =>
      ok([
        {
          id: "doc-1",
          applicant_id: "app-1",
          case_id: "case-1",
          document_request_id: "req-1",
          uploaded_by: "app-user",
          original_filename: "passport.pdf",
          content_type: "application/pdf",
          file_size: 2048,
          document_category: "IDENTITY",
          scan_status: "CLEAN",
          document_status: "AVAILABLE",
          is_client_visible: true,
          legal_hold: false,
          created_at: "2026-12-02T00:00:00Z",
          updated_at: "2026-12-02T00:00:00Z",
        },
      ])
    );
    client.reviewDocumentRequest.mockImplementation(() => ok({ ...REQUEST, status: "ACCEPTED" }));
    window.history.replaceState(null, "", "/admin?section=documents");
    render(<StaffWorkspace />);

    const downloads = await screen.findAllByRole("link", { name: /download passport\.pdf/i });
    expect(downloads[0]).toHaveAttribute("href", "/api/admin/documents/doc-1/download");

    fireEvent.click(screen.getByRole("button", { name: /accept passport bio page/i }));
    const dialog = await screen.findByRole("dialog", { name: /accept .passport bio page.\?/i });
    expect(client.reviewDocumentRequest).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: /accept document/i }));
    await waitFor(() =>
      expect(client.reviewDocumentRequest).toHaveBeenCalledWith("req-1", { decision: "ACCEPTED", rejection_reason: null })
    );
  });

  it("asks before changing an enquiry's status", async () => {
    client.updateEnquiryStatus.mockImplementation(() => ok({}));
    window.history.replaceState(null, "", "/admin?section=enquiries");
    render(<StaffWorkspace />);

    const name = await screen.findByRole("button", { name: /synthetic prospect/i });
    expect(name).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(name);
    expect(name).toHaveAttribute("aria-expanded", "true");
    fireEvent.change(screen.getByLabelText(/update status/i), { target: { value: "CLOSED" } });
    fireEvent.click(screen.getByRole("button", { name: /save status/i }));
    const dialog = await screen.findByRole("dialog", { name: /mark this enquiry as closed\?/i });
    expect(client.updateEnquiryStatus).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: /^save status$/i }));
    await waitFor(() => expect(client.updateEnquiryStatus).toHaveBeenCalledWith("enq-1", { status: "CLOSED" }));
  });

  it("asks before cancelling a task", async () => {
    client.getCaseTasks.mockImplementation(() =>
      ok([
        {
          id: "task-1",
          case_id: "case-1",
          title: "Call the employer",
          status: "OPEN",
          priority: "MEDIUM",
          assigned_to_user_id: null,
          due_at: null,
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        },
      ])
    );
    client.updateTask.mockImplementation(() => ok({}));
    window.history.replaceState(null, "", "/admin?section=cases&case=case-1");
    render(<StaffWorkspace />);

    fireEvent.change(await screen.findByLabelText(/status of task call the employer/i), { target: { value: "CANCELLED" } });
    const dialog = await screen.findByRole("dialog", { name: /cancel this task\?/i });
    expect(client.updateTask).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: /keep task/i }));
    expect(client.updateTask).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/status of task call the employer/i), { target: { value: "CANCELLED" } });
    fireEvent.click(within(await screen.findByRole("dialog", { name: /cancel this task\?/i })).getByRole("button", { name: /^cancel task$/i }));
    await waitFor(() => expect(client.updateTask).toHaveBeenCalledWith("task-1", { status: "CANCELLED" }));
    // Other status changes need no confirmation.
    fireEvent.change(screen.getByLabelText(/status of task call the employer/i), { target: { value: "DONE" } });
    await waitFor(() => expect(client.updateTask).toHaveBeenCalledWith("task-1", { status: "DONE" }));
  });

  it("filters appointments by consultant and date range", async () => {
    client.getAdminStaff.mockImplementation(() =>
      ok([
        { id: "u-1", full_name: "Synthetic User", roles: ["consultant"] },
        { id: "u-2", full_name: "Second Consultant", roles: ["consultant"] },
      ])
    );
    window.history.replaceState(null, "", "/admin?section=appointments");
    render(<StaffWorkspace />);

    fireEvent.change(await screen.findByLabelText(/^consultant$/i), { target: { value: "u-2" } });
    await waitFor(() =>
      expect(client.getAdminAppointments).toHaveBeenLastCalledWith(expect.objectContaining({ consultantUserId: "u-2" }))
    );
    fireEvent.change(screen.getByLabelText(/^show$/i), { target: { value: "past" } });
    await waitFor(() => {
      const params = client.getAdminAppointments.mock.calls.at(-1)?.[0];
      expect(params?.toDate).toBeTruthy();
      expect(params?.fromDate).toBeUndefined();
    });
  });
});
