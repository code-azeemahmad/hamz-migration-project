import { Suspense } from "react";
import { VerifyEmailView } from "@/components/auth/verify-email-view";

export const metadata = {
  title: "Verify Email",
  description: "Verify your email address to activate your HAMZ Migration applicant account.",
};

export default function VerifyEmailPage() {
  return (
    <div className="min-h-[calc(100vh-16rem)] flex items-center justify-center px-4 py-12 bg-[var(--hm-bg-canvas)]">
      <Suspense fallback={<div className="text-center text-sm text-[var(--hm-ink-muted)]">Loading verification...</div>}>
        <VerifyEmailView />
      </Suspense>
    </div>
  );
}
