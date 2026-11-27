import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import HomePage from "@/app/(public)/page";
import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";

describe("HAMZ Migration Public Homepage", () => {
  it("renders the reference hero headline, CTAs, and four visa pathway cards without exposing unverified MARN", () => {
    render(
      <>
        <SiteHeader />
        <main>
          <HomePage />
        </main>
        <SiteFooter />
      </>
    );

    const main = screen.getByRole("main");

    expect(
      within(main).getByRole("heading", {
        level: 1,
        name: /Trusted Australian Visa & Migration Pathways/i,
      })
    ).toBeInTheDocument();

    expect(
      within(main).getByRole("link", { name: /Book Consultation/i })
    ).toHaveAttribute("href", "/book-consultation");
    expect(
      within(main).getByRole("link", { name: /View Visa Options/i })
    ).toHaveAttribute("href", "/#visa-pathways");

    expect(within(main).getByText("Subclass 189")).toBeInTheDocument();
    expect(within(main).getByText("Subclass 190")).toBeInTheDocument();
    expect(within(main).getByText("Subclass 482")).toBeInTheDocument();
    expect(within(main).getByText("Subclass 500")).toBeInTheDocument();

    // Real MARN must be removed until owner verification is approved
    expect(screen.queryByText(/2619642/)).toBeNull();
    expect(
      screen.getAllByText(/MARN \[Pending Verification\]/i).length
    ).toBeGreaterThan(0);
  });

  it("enforces ADR-016 by never rendering public file upload inputs", () => {
    const { container } = render(<HomePage />);
    expect(container.querySelector('input[type="file"]')).toBeNull();
  });

  it("toggles the mobile navigation menu with accessible aria-expanded state", () => {
    render(<SiteHeader />);

    const toggle = screen.getByRole("button", {
      name: /Open navigation menu/i,
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveAccessibleName(/Close navigation menu/i);
  });
});
