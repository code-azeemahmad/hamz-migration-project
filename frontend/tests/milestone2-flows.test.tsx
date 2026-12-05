import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConsultationBookingFlow } from "@/components/public/consultation-booking-flow";
import { ContactEnquirySection } from "@/components/public/contact-enquiry-form";
import { SmartAssessmentWizard } from "@/components/public/smart-assessment-wizard";

const { submitPublicEnquiry, submitPublicAssessment } = vi.hoisted(() => ({
  submitPublicEnquiry: vi.fn(),
  submitPublicAssessment: vi.fn(),
}));

vi.mock("@/lib/bff-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bff-client")>();
  return {
    ...actual,
    bffClient: { ...actual.bffClient, submitPublicEnquiry, submitPublicAssessment },
  };
});

const ACCEPTED = {
  data: {
    id: "3f2a9b1c-0000-4000-8000-000000000001",
    status: "NEW",
    created_at: "2026-12-04T00:00:00Z",
  },
  error: null,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  // Workspace sections live in the URL; start every test on a clean one.
  window.history.replaceState(null, "", "/");
  submitPublicEnquiry.mockReset().mockResolvedValue(ACCEPTED);
  submitPublicAssessment.mockReset().mockResolvedValue(ACCEPTED);
});

describe("SmartAssessmentWizard", () => {
  it("validates step 1, progresses through conditional skilled questions, and submits only the chosen pathway's answers, without file inputs", async () => {
    const { container } = render(<SmartAssessmentWizard />);
    expect(container.querySelector('input[type="file"]')).toBeNull();

    // Trigger Step 1 validation error
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      /choose an area of interest/i
    );

    // Step 1 -> 2
    fireEvent.click(
      screen.getByRole("button", { name: /Skilled Migration/i })
    );
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));

    // Step 2 -> 3
    fireEvent.click(
      screen.getByRole("button", { name: /Outside Australia/i })
    );
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));

    // Step 3 conditional skilled fields
    fireEvent.change(screen.getByLabelText(/General Occupation/i), {
      target: { value: "Software Engineering" },
    });
    fireEvent.change(screen.getByLabelText(/Skilled Work Experience/i), {
      target: { value: "3_to_5" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));

    // Step 4 contact details
    fireEvent.change(screen.getByLabelText(/Full Name/i), {
      target: { value: "Sana Tariq" },
    });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: "sana@example.invalid" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));

    // Step 5 review & consent
    const checkboxes = screen.getAllByRole("checkbox");
    fireEvent.click(checkboxes[0]);
    fireEvent.click(checkboxes[1]);
    fireEvent.click(screen.getByRole("button", { name: /Submit assessment/i }));

    expect(
      await screen.findByText(/Assessment submitted \(ENQ-3F2A9B1C\)/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/No automated visa eligibility/i)).toBeInTheDocument();
    expect(submitPublicAssessment).toHaveBeenCalledTimes(1);
    const payload = submitPublicAssessment.mock.calls[0][0];
    expect(payload).toMatchObject({
      full_name: "Sana Tariq",
      email: "sana@example.invalid",
      preferred_contact_method: "EMAIL",
      area_of_interest: "skilled",
      location_status: "outside_australia",
      eligibility_disclaimer_acknowledged: true,
      consent_accepted: true,
      answers: { occupation_field: "Software Engineering", experience_years: "3_to_5" },
    });
    expect(Object.keys(payload.answers)).not.toContain("study_goal_level");
  });

  it("shows a friendly error and keeps the form when the backend rejects a duplicate", async () => {
    submitPublicAssessment.mockResolvedValueOnce({
      data: null,
      error: { detail: "dup", status_code: 409 },
    });
    render(<SmartAssessmentWizard />);
    fireEvent.click(screen.getByRole("button", { name: /Visitor/i }));
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
    fireEvent.click(screen.getByRole("button", { name: /Outside Australia/i }));
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: "Sana Tariq" } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: "sana@example.invalid" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
    const checkboxes = screen.getAllByRole("checkbox");
    fireEvent.click(checkboxes[0]);
    fireEvent.click(checkboxes[1]);
    fireEvent.click(screen.getByRole("button", { name: /Submit assessment/i }));
    expect(await screen.findByText(/already received a very similar enquiry/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Submit assessment/i })).toBeInTheDocument();
  });
});

describe("ContactEnquirySection", () => {
  it("enforces client-side validation, excludes file uploads, and submits to the BFF", async () => {
    const { container } = render(<ContactEnquirySection />);
    expect(container.querySelector('input[type="file"]')).toBeNull();

    // Submit empty form: one summary, each field marked and described, focus on the first.
    fireEvent.click(screen.getByRole("button", { name: /Send enquiry/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Please fix \d+ problems below/);
    const name = screen.getByLabelText(/Full Name/i);
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription(/.+/);
    await waitFor(() => expect(name).toHaveFocus());
    expect(screen.getByLabelText(/Your message/i)).toHaveAttribute("aria-invalid", "true");
    expect(submitPublicEnquiry).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Full Name/i), {
      target: { value: "Ali Raza" },
    });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: "ali@example.invalid" },
    });
    fireEvent.change(screen.getByLabelText(/^Topic/i), {
      target: { value: "General Migration Question" },
    });
    fireEvent.change(screen.getByLabelText(/Your message/i), {
      target: { value: "General enquiry regarding skilled visa consultation." },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /Send enquiry/i }));

    expect(await screen.findByText(/Enquiry received \(ENQ-3F2A9B1C\)/i)).toBeInTheDocument();
    expect(submitPublicEnquiry).toHaveBeenCalledWith(
      expect.objectContaining({
        full_name: "Ali Raza",
        email: "ali@example.invalid",
        category: "General Migration Question",
        preferred_contact_method: "EMAIL",
        consent_accepted: true,
      })
    );
  });
});

describe("ConsultationBookingFlow", () => {
  // "Today" is fixed so the two-week window does not move with the real date.
  const realResolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;
  /** The time zone the visitor's device reports (the page starts in it when it can). */
  function deviceZone(timeZone: string) {
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (
      this: Intl.DateTimeFormat
    ) {
      return { ...realResolvedOptions.call(this), timeZone };
    });
  }
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T02:00:00Z"));
    deviceZone("Australia/Melbourne");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const TYPE_ID = "6b0f1c2e-1111-4a6b-9c1d-000000000030";
  const CONSULTANT_ID = "7c1e2d3f-2222-4b7c-8d2e-000000000001";
  const STARTS_AT = "2026-12-14T04:00:00+00:00";

  function mockBookingApi(slots: unknown[]) {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith("/api/public/booking/consultation-types")) {
        return new Response(
          JSON.stringify([
            {
              id: TYPE_ID,
              code: "INITIAL_30",
              name: "Initial consultation",
              duration_minutes: 30,
              buffer_before_minutes: 0,
              buffer_after_minutes: 15,
              is_publicly_bookable: true,
              is_active: true,
            },
          ]),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ slots }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("books with live data only: chooses a type, mode and time, then hands off to sign-in with no personal data", async () => {
    mockBookingApi([
      {
        consultant_user_id: CONSULTANT_ID,
        consultant_name: "Demo Consultant",
        starts_at: STARTS_AT,
        ends_at: "2026-12-14T04:30:00+00:00",
        local_starts_at: "09:00",
        local_ends_at: "09:30",
        duration_minutes: 30,
      },
    ]);
    const { container } = render(<ConsultationBookingFlow />);
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByText(/WhatsApp|ADR-|ODR-|MOCK-BOOK|\bGiST\b|fail-closed/i)).toBeNull();
    // No name or email is asked for on the public page.
    expect(screen.queryByLabelText(/email/i)).toBeNull();

    expect(await screen.findByRole("radio", { name: /Initial consultation/ })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: /^Phone/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    // Step 2: no time is preselected, and continuing without one explains why.
    fireEvent.click(await screen.findByRole("radio", { name: "Pakistan time" }));
    const time = await screen.findByRole("radio", { name: /with Demo Consultant/ });
    expect(time).not.toBeChecked();
    expect(screen.getByRole("heading", { name: /Step 2 of 3/ })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a time to continue.");
    fireEvent.click(time);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    // Step 3: review, nothing booked yet, sign-in link carries only ids and choices.
    expect(screen.getByText(/This time is not booked yet/)).toBeInTheDocument();
    const review = container.querySelector("dl")!;
    expect(within(review).getByText("Phone")).toBeInTheDocument();
    expect(within(review).getByText("Demo Consultant")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Sign in to confirm/ });
    const redirect = decodeURIComponent(new URL(link.getAttribute("href")!, "http://x").searchParams.get("redirect")!);
    expect(redirect).toContain(`type=${TYPE_ID}`);
    expect(redirect).toContain(`consultant=${CONSULTANT_ID}`);
    expect(redirect).toContain("mode=PHONE");
    expect(redirect).toContain("tz=Asia/Karachi");
    expect(redirect).not.toMatch(/@|name=|email=/);
  });

  const slotAt = (startsAt: string) => ({
    consultant_user_id: CONSULTANT_ID,
    consultant_name: "Demo Consultant",
    starts_at: startsAt,
    ends_at: startsAt,
    local_starts_at: "",
    local_ends_at: "",
    duration_minutes: 30,
  });
  // 14 Dec: 10:00 am Melbourne = 4:00 am Pakistan (early morning there), and
  //         3:00 pm Melbourne = 9:00 am Pakistan (suits both).
  const EARLY_PKT = "2026-12-13T23:00:00Z";
  const SUITS_BOTH = STARTS_AT;

  async function toStep2() {
    await screen.findByRole("radio", { name: /Initial consultation/ });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("group", { name: "Day" });
  }

  it("says plainly when there are no free times in the next two weeks", async () => {
    mockBookingApi([]);
    render(<ConsultationBookingFlow />);
    await screen.findByRole("radio", { name: /Initial consultation/ });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText(/no free times in the next two weeks/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /send us an enquiry/i })).toHaveAttribute("href", "/contact");
    expect(screen.queryAllByRole("radio", { name: /with / })).toHaveLength(0);
  });

  it("loads two weeks at once, greys out empty days and opens on the first free day", async () => {
    const fetchMock = mockBookingApi([slotAt(EARLY_PKT), slotAt(SUITS_BOTH)]);
    render(<ConsultationBookingFlow />);
    await toStep2();

    const slotCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes("/booking/slots"));
    expect(slotCalls).toHaveLength(1);
    const params = new URL(String(slotCalls[0][0]), "http://x").searchParams;
    expect(params.get("start_date")).toBe("2026-12-05");
    expect(params.get("end_date")).toBe("2026-12-20");

    expect(screen.getByRole("radio", { name: "Monday 7 December, no free times" })).toBeDisabled();
    const free = screen.getByRole("radio", { name: "Monday 14 December, 2 free times" });
    expect(free).toBeEnabled();
    expect(free).toBeChecked();
    expect(screen.getByRole("group", { name: "Morning, with Demo Consultant" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Afternoon, with Demo Consultant" })).toBeInTheDocument();
  });

  it("shows both clocks on every time and warns about early mornings in Pakistan", async () => {
    mockBookingApi([slotAt(EARLY_PKT), slotAt(SUITS_BOTH)]);
    render(<ConsultationBookingFlow />);
    await toStep2();

    const early = screen.getByRole("radio", {
      name: "10:00 am Melbourne time, 4:00 am in Pakistan, early morning in Pakistan, with Demo Consultant",
    });
    expect(early.closest("label")).toHaveTextContent("4:00 am in Pakistan");
    expect(early.closest("label")).toHaveTextContent("Early morning there");
    fireEvent.click(early);
    expect(screen.getByText(/That is early morning in Pakistan/)).toBeInTheDocument();
  });

  it("filters to times that suit both clocks, clearing a chosen time that does not", async () => {
    mockBookingApi([slotAt(EARLY_PKT), slotAt(SUITS_BOTH)]);
    render(<ConsultationBookingFlow />);
    await toStep2();

    fireEvent.click(screen.getByRole("radio", { name: /^10:00 am Melbourne time/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /only times that suit both/i }));
    expect(screen.queryByRole("radio", { name: /^10:00 am Melbourne time/ })).toBeNull();
    expect(screen.getByRole("radio", { name: /^3:00 pm Melbourne time, 9:00 am in Pakistan, with/ })).not.toBeChecked();
    expect(screen.getByText(/so it was cleared/)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Monday 14 December, 1 free time" })).toBeChecked();
  });

  it("picks the next available time in one click, and switching clocks needs no new search", async () => {
    const fetchMock = mockBookingApi([slotAt(SUITS_BOTH), slotAt(EARLY_PKT)]);
    render(<ConsultationBookingFlow />);
    await toStep2();

    fireEvent.click(screen.getByRole("button", { name: /next available: mon 14 dec, 10:00 am/i }));
    expect(screen.getByRole("radio", { name: /^10:00 am Melbourne time/ })).toBeChecked();

    const searches = () => fetchMock.mock.calls.filter(([url]) => String(url).includes("/booking/slots")).length;
    const before = searches();
    fireEvent.click(screen.getByRole("radio", { name: "Pakistan time" }));
    expect(screen.getByRole("radio", { name: /^4:00 am Pakistan time, 10:00 am in Melbourne/ })).toBeChecked();
    expect(searches()).toBe(before);
  });

  it("starts in Pakistan time when the visitor's device is set to Pakistan", async () => {
    vi.restoreAllMocks();
    deviceZone("Asia/Karachi");
    mockBookingApi([slotAt(SUITS_BOTH)]);
    render(<ConsultationBookingFlow />);
    await toStep2();

    expect(screen.getByRole("radio", { name: "Pakistan time" })).toBeChecked();
    expect(screen.getByText(/because your device is set to it/)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^9:00 am Pakistan time, 3:00 pm in Melbourne/ })).toBeInTheDocument();
  });
});
