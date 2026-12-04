"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { MfaChallengeForm } from "@/components/auth/mfa-challenge-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LoadingState } from "@/components/workspace/workspace-ui";
import { cn } from "@/lib/utilities/cn";

type Audience = "applicant" | "staff";

/**
 * Client-side gate for the portal and staff workspace. It improves UX only:
 * the FastAPI backend remains the authority and rejects every unauthorised call.
 */
export function AuthGate({ audience, children }: { audience: Audience; children: ReactNode }) {
  const { isLoading, isAuthenticated, pendingMfa, isStaff, roles, user, logout, refreshUser } =
    useAuth();
  const router = useRouter();
  const pathname = usePathname() || (audience === "staff" ? "/admin" : "/portal");
  const mustSignIn = !isLoading && !pendingMfa && !isAuthenticated;

  useEffect(() => {
    if (mustSignIn) {
      // Keep the query (e.g. `/portal?book=1&…`) so the page can resume after sign-in.
      // The login form re-validates the target with getSafeRedirectPath.
      const target = `${pathname}${window.location.search}`;
      router.replace(`/login?redirect=${encodeURIComponent(target)}`);
    }
  }, [mustSignIn, pathname, router]);

  if (isLoading) {
    return (
      <Centered>
        <LoadingState label="Checking your session…" />
      </Centered>
    );
  }

  if (pendingMfa) {
    return (
      <Centered>
        <MfaChallengeForm onSuccess={() => void refreshUser()} />
      </Centered>
    );
  }

  if (mustSignIn) {
    return (
      <Centered>
        <LoadingState label="Redirecting to sign in…" />
      </Centered>
    );
  }

  const isApplicant = roles.includes("applicant");
  const wrongAudience = audience === "staff" ? !isStaff : !isApplicant;

  if (wrongAudience) {
    const otherHref = audience === "staff" ? "/portal" : "/admin";
    const otherLabel = audience === "staff" ? "Go to your client portal" : "Go to the staff workspace";
    return (
      <Centered>
        <Card className="w-full max-w-md space-y-4 bg-white p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--hm-danger-bg)] text-[var(--hm-danger-fg)]">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="font-editorial text-2xl font-semibold text-[var(--hm-primary)]">
            Access denied
          </h1>
          <p className="text-sm text-[var(--hm-ink-body)]">
            {audience === "staff"
              ? "This area is for HAMZ Migration staff only."
              : "The client portal is for applicant accounts."}{" "}
            You are signed in as <strong>{user?.email}</strong>.
          </p>
          <div className="flex flex-col gap-2">
            {(audience === "staff" ? isApplicant : isStaff) && (
              <Link href={otherHref} className={cn(buttonVariants({ size: "sm" }), "w-full")}>
                {otherLabel}
              </Link>
            )}
            <Button variant="secondary" size="sm" className="w-full" onClick={() => void logout()}>
              Sign out
            </Button>
          </div>
        </Card>
      </Centered>
    );
  }

  return <>{children}</>;
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--hm-bg-canvas)] p-4">
      {children}
    </div>
  );
}
