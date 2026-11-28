import { RegisterForm } from "@/components/auth/register-form";

export const metadata = {
  title: "Applicant Registration",
  description: "Create an applicant account to securely track migration cases and consultation bookings.",
};

export default function RegisterPage() {
  return (
    <div className="min-h-[calc(100vh-16rem)] flex items-center justify-center px-4 py-12 bg-[var(--hm-bg-canvas)]">
      <RegisterForm />
    </div>
  );
}
