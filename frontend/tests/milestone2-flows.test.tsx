import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AdminCommandCenterPrototype } from "@/components/admin/admin-command-center-prototype";
import { ApplicantPortalPrototype } from "@/components/portal/applicant-portal-prototype";
import { ConsultationBookingFlow } from "@/components/public/consultation-booking-flow";
import { ContactEnquirySection } from "@/components/public/contact-enquiry-form";
import { SmartAssessmentWizard } from "@/components/public/smart-assessment-wizard";

describe("SmartAssessmentWizard", () => {
  it("validates step 1, progresses through conditional skilled questions, and shows non-eligibility confirmation without file inputs", () => {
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
    fireEvent.click(
      screen.getByRole("button", { name: /Complete Preview Assessment/i })
    );

    expect(
      screen.getByText(/Assessment Enquiry Prepared \(MOCK-ASSESS-2026-001\)/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/No personal data was transmitted or stored/i)
    ).toBeInTheDocument();
  });
});

describe("ContactEnquirySection", () => {
  it("enforces client-side validation, excludes file uploads, and shows mock validation confirmation", () => {
    const { container } = render(<ContactEnquirySection />);
    expect(container.querySelector('input[type="file"]')).toBeNull();

    // Submit empty form
    fireEvent.click(
      screen.getByRole("button", { name: /Validate Preview Enquiry/i })
    );
    expect(screen.getAllByRole("alert").length).toBeGreaterThanOrEqual(4);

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
    fireEvent.click(
      screen.getByRole("button", { name: /Validate Preview Enquiry/i })
    );

    expect(
      screen.getByText(/Preview Enquiry Validated \(MOCK-ENQ-2026-042\)/i)
    ).toBeInTheDocument();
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

describe("ApplicantPortalPrototype & AdminCommandCenterPrototype", () => {
  it("keeps internal staff notes out of the Applicant Portal prototype", () => {
    render(<ApplicantPortalPrototype />);
    expect(screen.queryByText(/INTERNAL STAFF NOTE/i)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Document Vault/i }));
    fireEvent.click(screen.getByRole("button", { name: /Upload Preview/i }));
    expect(screen.getByRole("status")).toHaveTextContent(
      /Authenticated S3 presigned uploads and ClamAV scanning are disabled/i
    );
  });

  it("displays AWS CloudFront + WAF (ADR-015), separates internal notes, and filters applications in Admin prototype", () => {
    render(<AdminCommandCenterPrototype />);
    expect(screen.getByText(/AWS CloudFront \+ WAF/i)).toBeInTheDocument();
    expect(screen.queryByText(/Cloudflare/i)).toBeNull();
    expect(screen.queryByText(/2619642/)).toBeNull();

    fireEvent.change(screen.getByLabelText(/Filter demo applications/i), {
      target: { value: "David Mercer" },
    });
    expect(screen.getAllByText(/David Mercer/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Bilal Mahmood/i)).toBeNull();
  });
});
