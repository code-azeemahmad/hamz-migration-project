export function AustraliaMapMotif() {
  return (
    <div className="relative mx-auto w-full max-w-[540px]">
      <div className="relative overflow-hidden rounded-2xl border border-[var(--hm-border-subtle)] bg-gradient-to-br from-white via-[var(--hm-bg-canvas)] to-[var(--hm-sage)] p-6 shadow-[var(--hm-shadow-card)] sm:p-8">
        {/* Top subtle status chip */}
        <div className="mb-4 flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--hm-gold-soft)] bg-white/90 px-3 py-1 font-medium text-[var(--hm-primary)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--hm-gold)]" />
            Australia Migration Pathways
          </span>
          <span className="text-[11px] font-medium text-[var(--hm-ink-muted)]">
            PKT ↔ AEST / AEDT
          </span>
        </div>

        {/* Australia stylized vector map with sweeping gold & navy flow lines */}
        <svg
          viewBox="0 0 460 340"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label="Stylized map of Australia with migration pathway lines"
          className="h-auto w-full"
        >
          <defs>
            <linearGradient id="ausFill" x1="40" y1="30" x2="410" y2="300" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--hm-bg-canvas)" />
              <stop offset="60%" stopColor="var(--hm-sage)" />
              <stop offset="100%" stopColor="var(--hm-border-subtle)" />
            </linearGradient>
            <linearGradient id="navyRibbon" x1="120" y1="220" x2="415" y2="110" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--hm-primary)" stopOpacity="0.15" />
              <stop offset="55%" stopColor="var(--hm-primary)" stopOpacity="0.85" />
              <stop offset="100%" stopColor="var(--hm-primary-soft)" stopOpacity="0.95" />
            </linearGradient>
            <linearGradient id="goldRibbon" x1="50" y1="260" x2="405" y2="95" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--hm-gold)" stopOpacity="0.2" />
              <stop offset="50%" stopColor="var(--hm-gold)" stopOpacity="0.9" />
              <stop offset="100%" stopColor="var(--hm-gold-soft)" stopOpacity="0.7" />
            </linearGradient>
          </defs>

          {/* Subtle Australian mainland silhouette */}
          <path
            d="M126 78 L168 58 L195 36 L224 44 L232 68 L268 72 L292 42 L316 58 L322 86 L349 112 L374 148 L377 188 L354 226 L326 254 L286 258 L264 242 L238 228 L208 214 L164 218 L112 232 L78 224 L74 188 L64 146 L86 106 Z"
            fill="url(#ausFill)"
            stroke="var(--hm-border-strong)"
            strokeWidth="1.5"
          />
          {/* Tasmania */}
          <path
            d="M312 282 L334 282 L331 304 L315 303 Z"
            fill="url(#ausFill)"
            stroke="var(--hm-border-strong)"
            strokeWidth="1.5"
          />

          {/* Subtle state boundary lines */}
          <path d="M168 60 L164 218" stroke="var(--hm-border-subtle)" strokeWidth="1" strokeDasharray="3 3" />
          <path d="M166 135 L254 135 L254 236" stroke="var(--hm-border-subtle)" strokeWidth="1" strokeDasharray="3 3" />
          <path d="M254 135 L368 148" stroke="var(--hm-border-subtle)" strokeWidth="1" strokeDasharray="3 3" />
          <path d="M254 196 L360 198" stroke="var(--hm-border-subtle)" strokeWidth="1" strokeDasharray="3 3" />

          {/* Sweeping gold & navy pathway contours */}
          <path
            d="M36 226 C 145 205, 250 155, 424 108"
            stroke="url(#goldRibbon)"
            strokeWidth="2.5"
            fill="none"
          />
          <path
            d="M44 244 C 165 232, 275 182, 424 128"
            stroke="url(#navyRibbon)"
            strokeWidth="3.5"
            fill="none"
          />
          <path
            d="M52 256 C 180 250, 295 204, 420 144"
            stroke="var(--hm-primary)"
            strokeOpacity="0.22"
            strokeWidth="1.25"
            fill="none"
          />

          {/* Melbourne / Sydney corridor markers */}
          <circle cx="322" cy="242" r="5" fill="var(--hm-primary)" />
          <circle cx="322" cy="242" r="10" stroke="var(--hm-gold)" strokeWidth="1.5" strokeOpacity="0.8" />
          <circle cx="355" cy="204" r="4" fill="var(--hm-gold)" />
          <circle cx="96" cy="212" r="3.5" fill="var(--hm-primary-soft)" />
        </svg>

        {/* Bottom editorial preview note */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hm-border-subtle)] pt-4 text-xs text-[var(--hm-ink-muted)]">
          <div>
            <span className="font-semibold text-[var(--hm-primary)]">Melbourne Practice Hub</span>
            <span className="mx-1.5">·</span>
            <span>Consultation Mockup Preview</span>
          </div>
          <span className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-[var(--hm-primary)] border border-[var(--hm-border-subtle)]">
            Illustrative Visual
          </span>
        </div>
      </div>
    </div>
  );
}
