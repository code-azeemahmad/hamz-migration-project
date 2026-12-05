import Image from "next/image";
import { MapPin } from "lucide-react";
import { BUSINESS_PLACEHOLDER as b } from "@/lib/mock-data/public-content";

/*
 * Homepage hero card: the registered agent's owner-supplied portrait (LBV-02) with name,
 * title, MARN (LBV-03) and office (LBV-04). Every detail here is owner-confirmed; nothing new
 * is claimed. The portrait has a dark studio background, so it sits in a dark frame that
 * fades into the brand's deep green.
 */
export function ConsultantHeroCard() {
  const photo = b.leadConsultantPhoto;
  return (
    <figure className="relative mx-auto w-full max-w-[440px] overflow-hidden rounded-2xl border border-[var(--hm-border-subtle)] bg-white shadow-[var(--hm-shadow-card)]">
      <div className="relative aspect-[510/497] bg-black">
        <Image
          src={photo.src}
          alt={photo.alt}
          width={photo.width}
          height={photo.height}
          sizes="(min-width: 640px) 440px, 100vw"
          priority
          className="h-full w-full object-cover object-top"
        />
        {/* Fade the black background into deep green so the photo meets the brand palette. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[var(--hm-primary-hover)] to-transparent"
        />
      </div>

      <figcaption className="border-t-2 border-[var(--hm-gold)] px-6 py-5">
        <p className="font-editorial text-xl font-semibold text-[var(--hm-primary)]">{b.leadConsultantName}</p>
        <p className="mt-0.5 text-sm text-[var(--hm-ink-secondary)]">
          {b.leadConsultantTitle}
          <span aria-hidden="true"> · </span>
          <span className="whitespace-nowrap font-medium">{b.marnDisplay}</span>
        </p>
        <p className="mt-3 flex items-start gap-2 text-sm text-[var(--hm-ink-muted)]">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--hm-gold-deep)]" aria-hidden="true" />
          <span>
            {b.officeAddress}
            <span className="block">Meeting clients online across Australia and in Pakistan</span>
          </span>
        </p>
      </figcaption>
    </figure>
  );
}
