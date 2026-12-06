import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MfaEnrollmentForm } from "@/components/auth/mfa-enrollment-form";

const { mfaEnroll, mfaConfirm } = vi.hoisted(() => ({
  mfaEnroll: vi.fn(),
  mfaConfirm: vi.fn(),
}));

vi.mock("@/lib/bff-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bff-client")>();
  return { ...actual, bffClient: { ...actual.bffClient, mfaEnroll, mfaConfirm } };
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("MfaEnrollmentForm (HM-039 first staff sign-in)", () => {
  it("shows the setup key, confirms a code, then requires saving recovery codes", async () => {
    mfaEnroll.mockResolvedValue({
      data: {
        secret_base32: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
        provisioning_uri: "otpauth://totp/HAMZ%20Migration:a%40example.com?secret=X",
      },
      error: null,
    });
    mfaConfirm.mockResolvedValue({
      data: { mfa_enabled: true, recovery_codes: ["AAAA-1111", "BBBB-2222"], csrf_token: "c" },
      error: null,
    });
    const onSuccess = vi.fn();
    render(<MfaEnrollmentForm onSuccess={onSuccess} />);

    fireEvent.click(screen.getByRole("button", { name: "Show my setup key" }));
    expect(await screen.findByTestId("mfa-setup-key")).toHaveTextContent(
      "JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP",
    );
    expect(screen.getByRole("link", { name: /open in authenticator app/i })).toHaveAttribute(
      "href",
      expect.stringMatching(/^otpauth:\/\/totp\//),
    );

    fireEvent.change(screen.getByLabelText(/6-digit code/i), { target: { value: " 123456 " } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm and turn on" }));
    await waitFor(() => expect(mfaConfirm).toHaveBeenCalledWith("123456"));

    const codes = await screen.findByTestId("mfa-recovery-codes");
    expect(codes).toHaveTextContent("AAAA-1111");
    expect(screen.queryByTestId("mfa-setup-key")).toBeNull();

    const cont = screen.getByRole("button", { name: "Continue" });
    expect(cont).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/saved my recovery codes/i));
    fireEvent.click(cont);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
  });

  it("explains when the account already has an authenticator", async () => {
    mfaEnroll.mockResolvedValue({
      data: null,
      error: { error: "MFA_REQUIRED", detail: "Verify first.", status_code: 403 },
    });
    render(<MfaEnrollmentForm />);
    fireEvent.click(screen.getByRole("button", { name: "Show my setup key" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/already has an authenticator/i);
    expect(screen.queryByTestId("mfa-setup-key")).toBeNull();
  });
});
