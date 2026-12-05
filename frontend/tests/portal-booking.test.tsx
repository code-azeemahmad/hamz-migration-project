import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildLoginToBookPath,
  buildPortalBookingPath,
  parseBookingRequest,
} from "@/lib/utilities/booking-handoff";
import { getSafeRedirectPath } from "@/lib/utilities/safe-redirect";

// ---------------------------------------------------------------------------
// Portal booking (book a consultation inside the applicant portal). Synthetic data only.
// ---------------------------------------------------------------------------

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => "/portal",
}));

const auth = vi.hoisted(() => ({ current: { isAuthenticated: true } }));

vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({
    user: auth.current.isAuthenticated
      ? {
          id: "u-1",
          email: "synthetic.applicant@example.invalid",
          full_name: "Synthetic Applicant",
          phone: null,
          status: "ACTIVE",
          created_at: "2026-11-01T00:00:00Z",
        }
      : null,
    roles: auth.current.isAuthenticated ? ["applicant"] : [],
    permissions: ["appointment:read", "appointment:manage"],
    isLoading: false,
    isAuthenticated: auth.current.isAuthenticated,
    pendingMfa: false,
    isStaff: false,
    session: null,
    csrfToken: null,
    hasPermission: () => true,
    login: vi.fn(),
    verifyMfa: vi.fn(),
    logout: vi.fn(async () => undefined),
    refreshUser: vi.fn(async () => undefined),
    bootstrapCsrf: vi.fn(async () => null),
  }),
}));

const ok = <T,>(data: T) => Promise.resolve({ data, error: null });
const fail = (code: string, detail: string, status = 409) =>
  Promise.resolve({ data: null, error: { detail, error: code, status_code: status } });

const client = vi.hoisted(() => ({
  getApplicantCases: vi.fn(),
  getApplicantEnquiries: vi.fn(),
  getApplicantDocuments: vi.fn(),
  getApplicantDocumentRequests: vi.fn(),
  getApplicantAppointments: vi.fn(),
  getApplicantNotifications: vi.fn(),
  getApplicantUnreadMessageCount: vi.fn(),
  getPublicConsultationTypes: vi.fn(),
  getPublicBookingSlots: vi.fn(),
  bookAppointment: vi.fn(),
}));
vi.mock("@/lib/bff-client", () => ({ bffClient: client }));

import { ApplicantPortal } from "@/components/portal/applicant-portal";

/** Waits for an alert containing the text (empty live regions stay mounted, so pick by content). */
async function expectAlert(text: string | RegExp) {
  await waitFor(() => {
    const matches = screen
      .getAllByRole("alert")
      .filter((el) => (typeof text === "string" ? el.textContent?.includes(text) : text.test(el.textContent ?? "")));
    expect(matches.length).toBeGreaterThan(0);
  });
}

const TYPE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_TYPE_ID = "22222222-2222-4222-8222-222222222222";
const CONSULTANT_ID = "33333333-3333-4333-8333-333333333333";
const CASE_ID = "44444444-4444-4444-8444-444444444444";
// Monday 7 Jan 2030, 11:00 and 11:45 in Melbourne (AEDT, UTC+11).
const SLOT_A = "2030-01-07T00:00:00+00:00";
const SLOT_B = "2030-01-07T00:45:00+00:00";

const TYPES = [
  {
    id: TYPE_ID,
    code: "INITIAL_30",
    name: "Initial Migration Consultation",
    duration_minutes: 30,
    buffer_before_minutes: 0,
    buffer_after_minutes: 15,
    is_publicly_bookable: true,
    is_active: true,
  },
  {
    id: OTHER_TYPE_ID,
    code: "STRATEGY_60",
    name: "Comprehensive Visa Strategy Session",
    duration_minutes: 60,
    buffer_before_minutes: 0,
    buffer_after_minutes: 15,
    is_publicly_bookable: true,
    is_active: true,
  },
];

function slot(startsAt: string) {
  const end = new Date(new Date(startsAt).getTime() + 30 * 60 * 1000).toISOString();
  return {
    consultant_user_id: CONSULTANT_ID,
    consultant_name: "Demo Consultant",
    starts_at: startsAt,
    ends_at: end,
    local_starts_at: startsAt,
    local_ends_at: end,
    duration_minutes: 30,
  };
}

function stubPortal({ slots = [slot(SLOT_A), slot(SLOT_B)] } = {}) {
  client.getApplicantCases.mockImplementation(() =>
    ok([
      {
        id: CASE_ID,
        case_reference: "HM-2026-0001",
        visa_subclass_code: "189",
        title: "Skilled Independent",
        client_visible_status: "IN_REVIEW",
        created_at: "2026-11-20T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        events: [],
      },
    ])
  );
  client.getApplicantEnquiries.mockImplementation(() => ok([]));
  client.getApplicantDocuments.mockImplementation(() => ok([]));
  client.getApplicantDocumentRequests.mockImplementation(() => ok([]));
  client.getApplicantAppointments.mockImplementation(() => ok([]));
  client.getApplicantNotifications.mockImplementation(() => ok([]));
  client.getApplicantUnreadMessageCount.mockImplementation(() => ok({ unread_count: 0 }));
  client.getPublicConsultationTypes.mockImplementation(() => ok(TYPES));
  client.getPublicBookingSlots.mockImplementation((p: { timezone: string }) =>
    ok({ timezone: p.timezone, consultation_type: TYPES[0], slots })
  );
  client.bookAppointment.mockImplementation(() => ok({ id: "appt-new", status: "CONFIRMED" }));
}

beforeEach(() => {
  // Workspace sections live in the URL; start every test on a clean one.
  window.history.replaceState(null, "", "/");
  vi.clearAllMocks();
  auth.current = { isAuthenticated: true };
  window.history.replaceState(null, "", "/portal");
});

async function openBookingFromAppointments() {
  render(<ApplicantPortal />);
  fireEvent.click(await screen.findByRole("link", { name: /^appointments/i }));
  fireEvent.click(await screen.findByRole("button", { name: /book your first consultation/i }));
}

// ---------------------------------------------------------------------------
// Hand-off parameters (public page -> sign-in -> portal)
// ---------------------------------------------------------------------------

describe("booking hand-off", () => {
  it("round-trips a chosen slot through the portal URL", () => {
    const path = buildPortalBookingPath({
      consultationTypeId: TYPE_ID,
      startsAt: SLOT_A,
      consultantUserId: CONSULTANT_ID,
      meetingMode: "PHONE",
      timezone: "Australia/Melbourne",
    });
    expect(path.startsWith("/portal?book=1&")).toBe(true);
    const parsed = parseBookingRequest(path.slice(path.indexOf("?")));
    expect(parsed).toEqual({
      open: true,
      preselection: {
        consultationTypeId: TYPE_ID,
        startsAt: SLOT_A,
        consultantUserId: CONSULTANT_ID,
        meetingMode: "PHONE",
        timezone: "Australia/Melbourne",
      },
    });
  });

  it("builds a login link the login page accepts and returns to intact", () => {
    const login = buildLoginToBookPath({ consultationTypeId: TYPE_ID, startsAt: SLOT_A });
    const redirect = new URLSearchParams(login.slice(login.indexOf("?"))).get("redirect");
    expect(getSafeRedirectPath(redirect, "/fallback")).toBe(redirect);
    expect(redirect).toContain(`type=${TYPE_ID}`);
  });

  it("drops anything that is not a valid id, instant, mode or timezone", () => {
    const parsed = parseBookingRequest(
      "?book=1&type=initial-30&start=javascript:alert(1)&consultant=x&mode=TELEPATHY&tz=Mars/Base"
    );
    expect(parsed).toEqual({ open: true, preselection: null });
    // A start time without a valid type is ignored; a lone valid type is kept.
    expect(parseBookingRequest(`?book=1&type=${TYPE_ID}&start=tomorrow`).preselection).toEqual({
      consultationTypeId: TYPE_ID,
    });
    expect(parseBookingRequest(`?type=${TYPE_ID}`).open).toBe(false);
  });

  it("never puts an invalid public-page placeholder into the link", () => {
    const path = buildPortalBookingPath({
      consultationTypeId: "initial-30",
      startsAt: SLOT_A,
      consultantUserId: "cons-default",
    });
    expect(path).toBe("/portal?book=1");
  });
});

// ---------------------------------------------------------------------------
// Portal booking form
// ---------------------------------------------------------------------------

describe("Portal booking", () => {
  it("keeps the query string when sending a signed-out visitor to sign in", async () => {
    auth.current = { isAuthenticated: false };
    window.history.replaceState(null, "", `/portal?book=1&type=${TYPE_ID}`);
    render(<ApplicantPortal />);
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(
        `/login?redirect=${encodeURIComponent(`/portal?book=1&type=${TYPE_ID}`)}`
      )
    );
    expect(client.getApplicantCases).not.toHaveBeenCalled();
  });

  it("books a chosen time from the appointments tab", async () => {
    stubPortal();
    await openBookingFromAppointments();

    const confirm = await screen.findByRole("button", { name: /confirm booking/i });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/show times in/i), { target: { value: "Australia/Melbourne" } });
    fireEvent.click(await screen.findByRole("radio", { name: /11:45.*Demo Consultant/i }));
    fireEvent.click(screen.getByRole("radio", { name: /^phone$/i }));
    fireEvent.change(screen.getByLabelText(/related case/i), { target: { value: CASE_ID } });
    fireEvent.change(screen.getByLabelText(/anything we should know/i), {
      target: { value: "  Partner will join.  " },
    });
    fireEvent.click(screen.getByRole("button", { name: /confirm booking/i }));

    await waitFor(() => expect(client.bookAppointment).toHaveBeenCalledTimes(1));
    const payload = client.bookAppointment.mock.calls[0][0];
    expect(payload).toMatchObject({
      consultation_type_id: TYPE_ID,
      consultant_user_id: CONSULTANT_ID,
      starts_at: SLOT_B,
      applicant_timezone: "Australia/Melbourne",
      meeting_mode: "PHONE",
      case_id: CASE_ID,
      notes: "Partner will join.",
    });
    expect(payload.idempotency_key).toMatch(/^portal-[0-9a-f-]{32,36}$/);
    expect(await screen.findByText(/booked: initial migration consultation/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /confirm booking/i })).not.toBeInTheDocument();
    // Appointments reload after booking (initial load + reload).
    await waitFor(() => expect(client.getApplicantAppointments).toHaveBeenCalledTimes(2));
    // The request key is never written to browser storage.
    expect(JSON.stringify({ ...window.localStorage })).not.toContain(payload.idempotency_key);
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain(payload.idempotency_key);
  });

  it("opens prefilled with the time chosen on the public page and cleans the URL", async () => {
    stubPortal();
    window.history.replaceState(
      null,
      "",
      buildPortalBookingPath({
        consultationTypeId: TYPE_ID,
        startsAt: SLOT_B,
        consultantUserId: CONSULTANT_ID,
        meetingMode: "IN_PERSON_MELBOURNE",
        timezone: "Australia/Melbourne",
      })
    );
    render(<ApplicantPortal />);

    expect(await screen.findByText(/we kept the time you chose/i)).toBeInTheDocument();
    // The hand-off parameters are gone; only the open section remains.
    expect(window.location.search).toBe("?section=appointments");
    expect(screen.getByRole("radio", { name: /11:45.*Demo Consultant/i })).toBeChecked();
    expect(screen.getByRole("radio", { name: /in person/i })).toBeChecked();
    expect(screen.getByLabelText(/show times in/i)).toHaveValue("Australia/Melbourne");
    expect(client.getPublicBookingSlots).toHaveBeenCalledWith(
      expect.objectContaining({ consultationTypeId: TYPE_ID, timezone: "Australia/Melbourne" })
    );

    fireEvent.click(screen.getByRole("button", { name: /confirm booking/i }));
    await waitFor(() =>
      expect(client.bookAppointment).toHaveBeenCalledWith(
        expect.objectContaining({
          starts_at: SLOT_B,
          consultant_user_id: CONSULTANT_ID,
          meeting_mode: "IN_PERSON_MELBOURNE",
          case_id: null,
        })
      )
    );
  });

  it("says so when the chosen time has gone, and selects nothing", async () => {
    stubPortal({ slots: [slot(SLOT_A)] });
    window.history.replaceState(
      null,
      "",
      buildPortalBookingPath({ consultationTypeId: TYPE_ID, startsAt: SLOT_B, consultantUserId: CONSULTANT_ID })
    );
    render(<ApplicantPortal />);

    await expectAlert(/no longer available/i);
    expect(screen.getByRole("button", { name: /confirm booking/i })).toBeDisabled();
    for (const radio of within(screen.getByRole("group", { name: /^time/i })).getAllByRole("radio")) {
      expect(radio).not.toBeChecked();
    }
  });

  it("refreshes the times when the slot was taken in the meantime", async () => {
    stubPortal();
    client.bookAppointment.mockImplementation(() => fail("BOOKING_CONFLICT", "Slot taken"));
    await openBookingFromAppointments();

    fireEvent.click((await screen.findAllByRole("radio", { name: /Demo Consultant/i }))[0]);
    const before = client.getPublicBookingSlots.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: /confirm booking/i }));

    await expectAlert(/just been taken/i);
    await waitFor(() => expect(client.getPublicBookingSlots.mock.calls.length).toBe(before + 1));
    expect(screen.getByRole("button", { name: /confirm booking/i })).toBeDisabled();
  });

  it("starts in the visitor's own clock: Pakistan for Pakistan, Melbourne for everyone else", async () => {
    const real = Intl.DateTimeFormat.prototype.resolvedOptions;
    const device = (timeZone: string) =>
      vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (
        this: Intl.DateTimeFormat
      ) {
        return { ...real.call(this), timeZone };
      });

    stubPortal();
    const spy = device("Europe/London");
    await openBookingFromAppointments();
    expect(await screen.findByLabelText(/show times in/i)).toHaveValue("Australia/Melbourne");
    spy.mockRestore();
    cleanup();

    stubPortal();
    const spy2 = device("Asia/Karachi");
    await openBookingFromAppointments();
    expect(await screen.findByLabelText(/show times in/i)).toHaveValue("Asia/Karachi");
    spy2.mockRestore();
  });

  it("shows the other clock on every time, warns about early mornings and filters to times that suit both", async () => {
    // 11:00 am Melbourne = 5:00 am Pakistan; 3:00 pm Melbourne = 9:00 am Pakistan.
    stubPortal({ slots: [slot(SLOT_A), slot("2030-01-07T04:00:00+00:00")] });
    await openBookingFromAppointments();
    fireEvent.change(await screen.findByLabelText(/show times in/i), { target: { value: "Australia/Melbourne" } });

    const early = await screen.findByRole("radio", { name: /11:00 am.*5:00 am in Pakistan.*Early morning in Pakistan/i });
    fireEvent.click(early);
    expect(screen.getByRole("group", { name: "Morning" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Afternoon" })).toBeInTheDocument();
    expect(screen.getByLabelText(/^day$/i).textContent).toMatch(/2 times/);

    fireEvent.click(screen.getByRole("checkbox", { name: /only times that suit both/i }));
    expect(screen.queryByRole("radio", { name: /11:00 am/i })).toBeNull();
    expect(screen.getByRole("radio", { name: /3:00 pm.*9:00 am in Pakistan/i })).not.toBeChecked();
    expect(screen.getByRole("button", { name: /confirm booking/i })).toBeDisabled();
  });

  it("shows other errors from the server as they are", async () => {
    stubPortal();
    client.bookAppointment.mockImplementation(() => fail("CASE_NOT_FOUND", "Case not found.", 404));
    await openBookingFromAppointments();
    fireEvent.click((await screen.findAllByRole("radio", { name: /Demo Consultant/i }))[0]);
    fireEvent.click(screen.getByRole("button", { name: /confirm booking/i }));
    await expectAlert("Case not found.");
  });
});
