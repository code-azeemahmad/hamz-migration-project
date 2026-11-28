import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";

export const metadata = {
  title: "Sign In",
  description: "Sign in to your HAMZ Migration Applicant Portal or Staff Console.",
};

export default function LoginPage() {
  return (
    <div className="min-h-[calc(100vh-16rem)] flex items-center justify-center px-4 py-12 bg-[var(--hm-bg-canvas)]">
      <Suspense fallback={<div className="text-center text-sm text-[var(--hm-ink-muted)]">Loading sign-in...</div>}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
