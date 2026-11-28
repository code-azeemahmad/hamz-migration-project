import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata = {
  title: "Forgot Password",
  description: "Request a password reset link for your HAMZ Migration account.",
};

export default function ForgotPasswordPage() {
  return (
    <div className="min-h-[calc(100vh-16rem)] flex items-center justify-center px-4 py-12 bg-[var(--hm-bg-canvas)]">
      <ForgotPasswordForm />
    </div>
  );
}
