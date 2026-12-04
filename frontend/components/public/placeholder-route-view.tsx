import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Container } from "@/components/ui/container";

interface PlaceholderRouteViewProps {
  badge: string;
  title: string;
  description: string;
  governanceNotes: string[];
}

export function PlaceholderRouteView({
  badge,
  title,
  description,
  governanceNotes,
}: PlaceholderRouteViewProps) {
  return (
    <section className="py-14 sm:py-20">
      <Container className="max-w-3xl">
        <Badge variant="placeholder">{badge}</Badge>
        <h1 className="mt-4 font-editorial text-3xl font-semibold text-[var(--hm-primary)] sm:text-4xl">
          {title}
        </h1>
        <p className="mt-4 text-base leading-relaxed text-[var(--hm-ink-body)]">
          {description}
        </p>

        <Card className="mt-8 border-[var(--hm-gold-soft)] bg-white">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ShieldAlert
                className="h-5 w-5 text-[var(--hm-gold-deep)]"
                aria-hidden="true"
              />
              <span>Placeholder Scope &amp; Governance Safeguards</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-2 pl-5 text-sm text-[var(--hm-ink-body)]">
              {governanceNotes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
            <div className="mt-6">
              <Link
                href="/"
                className={buttonVariants({ variant: "primary", size: "md" })}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back to Homepage</span>
              </Link>
            </div>
          </CardContent>
        </Card>
      </Container>
    </section>
  );
}
