import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MyAvailability } from "@/components/admin/my-availability";

const api = vi.hoisted(() => ({
  getMyAvailability: vi.fn(),
  addMyAvailability: vi.fn(),
  deleteMyAvailability: vi.fn(),
  getMyBlackouts: vi.fn(),
  addMyBlackout: vi.fn(),
  deleteMyBlackout: vi.fn(),
}));

vi.mock("@/lib/bff-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bff-client")>();
  return { ...actual, bffClient: { ...actual.bffClient, ...api } };
});

vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ isAuthenticated: true, roles: ["consultant"], hasPermission: () => true }),
}));

const RULE = {
  id: "r1",
  consultant_user_id: "u1",
  day_of_week: 2,
  local_start_time: "10:00:00",
  local_end_time: "16:00:00",
  iana_timezone: "Australia/Melbourne",
  is_active: true,
  created_at: "2026-12-06T00:00:00Z",
};

afterEach(() => vi.clearAllMocks());

describe("MyAvailability (HM-039)", () => {
  it("lists weekly hours and adds a new rule with the selected day and times", async () => {
    api.getMyAvailability.mockResolvedValue({ data: [RULE], error: null });
    api.getMyBlackouts.mockResolvedValue({ data: [], error: null });
    api.addMyAvailability.mockResolvedValue({ data: { ...RULE, id: "r2" }, error: null });
    render(<MyAvailability />);

    expect(await screen.findByTestId("availability-rules")).toHaveTextContent("Wednesday 10:00–16:00");

    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "09:30" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "12:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Add hours" }));

    await waitFor(() =>
      expect(api.addMyAvailability).toHaveBeenCalledWith({
        day_of_week: 4,
        local_start_time: "09:30:00",
        local_end_time: "12:00:00",
        iana_timezone: "Australia/Melbourne",
      }),
    );
    expect(await screen.findByText("Added Friday 09:30–12:00.")).toBeInTheDocument();
  });

  it("refuses an end time before the start without calling the server", async () => {
    api.getMyAvailability.mockResolvedValue({ data: [], error: null });
    api.getMyBlackouts.mockResolvedValue({ data: [], error: null });
    render(<MyAvailability />);
    expect(await screen.findByText("No weekly hours yet")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "15:00" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "14:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Add hours" }));
    expect(await screen.findByText(/end time must be after/i)).toBeInTheDocument();
    expect(api.addMyAvailability).not.toHaveBeenCalled();
  });

  it("removes a rule", async () => {
    api.getMyAvailability.mockResolvedValue({ data: [RULE], error: null });
    api.getMyBlackouts.mockResolvedValue({ data: [], error: null });
    api.deleteMyAvailability.mockResolvedValue({ data: null, error: null });
    render(<MyAvailability />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove Wednesday 10:00–16:00" }));
    await waitFor(() => expect(api.deleteMyAvailability).toHaveBeenCalledWith("r1"));
  });
});

describe("BFF proxy: 204 No Content", () => {
  it("returns an empty 204 instead of throwing on a DELETE", async () => {
    const { DELETE } = await import("@/app/api/admin/availability/[id]/route");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.example.com.au");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
    const { NextRequest } = await import("next/server");
    const req = new NextRequest("https://www.example.com.au/api/admin/availability/r1", {
      method: "DELETE",
      headers: { origin: "https://www.example.com.au", "x-csrf-token": "t", cookie: "hamz_session=s" },
    });
    const res = await DELETE(req, { params: Promise.resolve({ id: "r1" }) });
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});
