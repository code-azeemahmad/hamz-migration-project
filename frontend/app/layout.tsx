import type { Metadata } from "next";
import "@/styles/globals.css";
import { AuthProvider } from "@/components/auth/auth-provider";

export const metadata: Metadata = {
  title: {
    default: "HAMZ Migration | Australian Visa & Migration Pathways (Preview)",
    template: "%s | HAMZ Migration (Preview)",
  },
  description:
    "Local frontend preview for HAMZ Migration. Content uses unverified placeholders pending owner and legal sign-off.",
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
