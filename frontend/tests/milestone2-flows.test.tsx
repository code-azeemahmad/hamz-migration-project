import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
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

beforeEach(() => {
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

    // Submit empty form
    fireEvent.click(screen.getByRole("button", { name: /Send enquiry/i }));
    expect(screen.getAllByRole("alert").length).toBeGreaterThanOrEqual(4);
    expect(submitPublicEnquiry).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Full Name/i), {
      target: { value: "Ali Raza" },
    });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: "ali@example.invalid" },
    });
    fireEvent.change(screen.getByLabelText(/Enquiry Category/i), {
      target: { value: "General Migration Question" },
    });
    fireEvent.change(screen.getByLabelText(/Enquiry Message/i), {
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
  it("keeps ADR-004 OPEN, enforces ADR-016 without public uploads, excludes WhatsApp, and navigates 4 steps", () => {
    const { container } = render(<ConsultationBookingFlow />);
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByText(/WhatsApp/i)).toBeNull();
    expect(screen.getByText(/ADR-004 OPEN/i)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Continue to Date & Time/i })
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Continue to Details/i })
    );

    expect(
      screen.getByText(/ADR-016 Security Enforcement/i)
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Full Name/i), {
      target: { value: "Usman Tariq" },
    });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: "usman@example.invalid" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Review Summary/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /Confirm Preview Slot/i })
    );

    expect(
      screen.getByText(/Consultation Slot Preview Selected \(MOCK-BOOK-2026-019\)/i)
    ).toBeInTheDocument();
  });
});
