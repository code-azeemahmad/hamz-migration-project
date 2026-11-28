import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

export const metadata = {
  title: "Reset Password",
  description: "Set a new password for your HAMZ Migration account.",
};

export default function ResetPasswordPage() {
  return (
    <div className="min-h-[calc(100vh-16rem)] flex items-center justify-center px-4 py-12 bg-[var(--hm-bg-canvas)]">
      <Suspense fallback={<div className="text-center text-sm text-[var(--hm-ink-muted)]">Loading reset form...</div>}>
        <ResetPasswordForm />
      </Suspense>
    </div>
  );
}
