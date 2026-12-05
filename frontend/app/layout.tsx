import type { Metadata } from "next";
import "@/styles/globals.css";
import { AuthProvider } from "@/components/auth/auth-provider";

// HM-036: every page renders per request so Next.js can stamp the CSP nonce (proxy.ts) on its
// inline scripts. Statically prerendered HTML would carry no nonce and be blocked.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    default: "HAMZ Migration | Australian migration and study services, Melbourne",
    template: "%s | HAMZ Migration",
  },
  description:
    "Australian visa and study guidance from a registered migration agent in Melbourne, for applicants in Australia and Pakistan.",
  // Not yet launched (ODR-009): keep search engines out until the owner approves launch.
  robots: {
    index: false,
    follow: false,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
