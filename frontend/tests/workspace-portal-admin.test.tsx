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
    expect(screen.getByText(/documents we need from you/i)).toBeInTheDocument();
    expect(
      within(screen.getByRole("button", { name: /^documents/i })).getByLabelText("1 pending")
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("button", { name: /^messages/i })).getByLabelText("1 pending")
    ).toBeInTheDocument();
    expect(screen.queryByText(/internal note/i)).toBeNull();
    expect(screen.queryByText(/fictional|demo|mock/i)).toBeNull();
  });

  it("uploads a file against a document request", async () => {
    auth.current = signedIn(["applicant"], APPLICANT_PERMS, false);
    stubPortal();
    client.uploadApplicantDocument.mockImplementation(() => ok({ id: "doc-1" }));
    render(<ApplicantPortal />);

    fireEvent.click(await screen.findByRole("button", { name: /^documents/i }));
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

    fireEvent.click(await screen.findByRole("button", { name: /^appointments/i }));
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
    expect(within(nav).getByRole("button", { name: /cases/i })).toBeInTheDocument();
    expect(within(nav).queryByRole("button", { name: /audit/i })).toBeNull();
    expect(await screen.findByRole("heading", { name: /documents awaiting review/i })).toBeInTheDocument();
  });

  it("converts an enquiry into a case assigned to a consultant", async () => {
    auth.current = signedIn(["consultant"], CONSULTANT_PERMS, true);
    stubStaff();
    client.convertEnquiryToCase.mockImplementation(() => ok({ ...INTERNAL_CASE, id: "case-9", case_reference: "HM-2026-0009" }));
    render(<StaffWorkspace />);

    fireEvent.click(screen.getByRole("button", { name: /^enquiries$/i }));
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

    fireEvent.click(screen.getByRole("button", { name: /^cases$/i }));
    fireEvent.click(await screen.findByRole("button", { name: "HM-2026-0001" }));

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

    fireEvent.click(screen.getByRole("button", { name: /^documents$/i }));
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

    fireEvent.click(screen.getByRole("button", { name: /^messages/i }));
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

    expect(await screen.findByText(/you have 1 unread message/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /read messages/i }));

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
