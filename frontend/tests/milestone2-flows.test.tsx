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

  it("shows no made-up times when a day has none", async () => {
    mockBookingApi([]);
    render(<ConsultationBookingFlow />);
    await screen.findByRole("radio", { name: /Initial consultation/ });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText(/No free times on this day/)).toBeInTheDocument();
    expect(screen.queryAllByRole("radio", { name: /with / })).toHaveLength(0);
  });
});
