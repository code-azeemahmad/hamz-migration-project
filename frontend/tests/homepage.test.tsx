import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HomePage from "@/app/(public)/page";
import PublicLayout from "@/app/(public)/layout";
import AboutPage from "@/app/(public)/about/page";
import ArtAppealsPage from "@/app/(public)/art-appeals/page";
import DisclaimerPage from "@/app/(public)/disclaimer/page";
import PrivacyPage from "@/app/(public)/privacy/page";
import ServicesPage from "@/app/(public)/services/page";
import StudyInAustraliaPage from "@/app/(public)/study-in-australia/page";
import TermsPage from "@/app/(public)/terms/page";
import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";

vi.mock("next/navigation", () => ({ usePathname: () => "/services" }));

// Internal codes and prototype wording that must never reach visitors (ODR-009).
const JARGON = /\b(ADR|ODR|LBV|HM)-\d|MOCK-|Prototype|Placeholder|Pending Verification|fail-closed|\bGiST\b|\(Preview\)|Unverified/i;

describe("Public homepage", () => {
  it("answers who, what and how to book, with the owner-confirmed MARN", () => {
    render(
      <PublicLayout>
        <HomePage />
      </PublicLayout>
    );
    const main = screen.getByRole("main");

    expect(within(main).getByRole("heading", { level: 1, name: /Guidance for your Australian visa/i })).toBeInTheDocument();
    expect(within(main).getAllByRole("link", { name: "Book a consultation" })[0]).toHaveAttribute("href", "/book-consultation");
    expect(within(main).getByRole("link", { name: /Start the visa assessment/i })).toHaveAttribute("href", "/smart-assessment");
    for (const subclass of ["189", "190", "482", "500"]) {
      expect(within(main).getByText(`Subclass ${subclass}`)).toBeInTheDocument();
    }
    // Repeated "Learn more" links say which visa they are about.
    expect(within(main).getByRole("link", { name: /Learn more about the Student visa/i })).toHaveAttribute(
      "href",
      "/study-in-australia"
    );

    expect(screen.getAllByText(/MARN 2619642/).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(JARGON);
    expect(screen.queryByText(/example-placeholder\.invalid/)).toBeNull();
  });

  it("introduces the agent in the hero: portrait, name, title, MARN and office", () => {
    render(<HomePage />);
    const hero = screen.getAllByRole("figure")[0];
    expect(within(hero).getByRole("img", { name: "Hamza Asghar, Migration Practitioner at HAMZ Migration" })).toBeInTheDocument();
    expect(hero).toHaveTextContent("Hamza Asghar");
    expect(hero).toHaveTextContent("Migration Practitioner");
    expect(hero).toHaveTextContent("MARN 2619642");
    expect(hero).toHaveTextContent("Level 26, 360 Collins St, Melbourne VIC 3000");
  });

  it("has a skip link to the main content and one h1", () => {
    render(
      <PublicLayout>
        <HomePage />
      </PublicLayout>
    );
    const skip = screen.getByRole("link", { name: "Skip to main content" });
    expect(skip).toHaveAttribute("href", "#main");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("never renders public file upload inputs", () => {
    const { container } = render(<HomePage />);
    expect(container.querySelector('input[type="file"]')).toBeNull();
  });
});

describe("Site header", () => {
  it("offers sign in and booking, and marks the current page", () => {
    render(<SiteHeader />);
    expect(screen.getAllByRole("link", { name: "Book a consultation" })[0]).toHaveAttribute("href", "/book-consultation");
    expect(screen.getAllByRole("link", { name: "Sign in" })[0]).toHaveAttribute("href", "/login");
    expect(screen.getAllByRole("link", { name: "Services" })[0]).toHaveAttribute("aria-current", "page");
    expect(document.body.textContent).not.toMatch(JARGON);
  });

  it("opens the mobile menu, and Escape closes it and returns focus to the button", () => {
    render(<SiteHeader />);
    const toggle = screen.getByRole("button", { name: /Open navigation menu/i });
    const menu = document.getElementById("site-menu")!;
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(menu).not.toBeVisible();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveAccessibleName(/Close navigation menu/i);
    expect(menu).toBeVisible();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(menu).not.toBeVisible();
    expect(toggle).toHaveFocus();
  });

  it("closes the mobile menu when a link is chosen", () => {
    render(<SiteHeader />);
    const toggle = screen.getByRole("button", { name: /Open navigation menu/i });
    fireEvent.click(toggle);
    fireEvent.click(within(document.getElementById("site-menu")!).getByRole("link", { name: "About" }));
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });
});

describe("Site footer", () => {
  it("has contact links, legal links and the not-yet-launched note, without demo links", () => {
    render(<SiteFooter />);
    expect(screen.getByRole("link", { name: "hello@hamzmigration.com" })).toHaveAttribute("href", "mailto:hello@hamzmigration.com");
    const legal = screen.getByRole("navigation", { name: "Legal" });
    for (const name of ["Privacy", "Terms", "Disclaimer"]) {
      expect(within(legal).getByRole("link", { name })).toBeInTheDocument();
    }
    expect(screen.getByText(/not yet launched/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /demo|admin/i })).toBeNull();
    expect(document.body.textContent).not.toMatch(JARGON);
  });
});

describe("Information and legal pages", () => {
  const pages = [
    ["Services", ServicesPage],
    ["Study in Australia", StudyInAustraliaPage],
    ["ART and appeals", ArtAppealsPage],
    ["About HAMZ Migration", AboutPage],
    ["Privacy", PrivacyPage],
    ["Terms of use", TermsPage],
    ["Disclaimer", DisclaimerPage],
  ] as const;

  it.each(pages)("%s has its heading, a visible draft mark and no internal codes", (title, Page) => {
    render(<Page />);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByText("Draft — awaiting review")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(JARGON);
  });

  it("services has the anchors other pages link to", () => {
    render(<ServicesPage />);
    for (const id of ["skilled-migration", "employer-sponsored", "family", "student"]) {
      expect(document.getElementById(id)).not.toBeNull();
    }
  });

  it("legal drafts say they are not in force", () => {
    for (const Page of [PrivacyPage, TermsPage, DisclaimerPage]) {
      const { unmount } = render(<Page />);
      expect(screen.getByText(/not (yet )?in force/i)).toBeInTheDocument();
      unmount();
    }
  });

  it("external links open in a new tab and say so", () => {
    render(<ServicesPage />);
    const link = screen.getByRole("link", { name: /immi\.homeaffairs\.gov\.au/ });
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAccessibleName(/opens in a new tab/);
  });
});
