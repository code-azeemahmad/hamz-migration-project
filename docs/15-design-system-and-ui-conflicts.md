# Reference UI Design System & Specification Conflicts (`Phase 1`)

**Source Artifacts:** `reference_ui/home.jpeg`, `reference_ui/app.jpeg`, `reference_ui/schedule.jpeg`, `reference_ui/command center.jpeg`  
**Status:** Phase 1 Design Baseline (`PROPOSED` — requires owner approval in `HM-002` / `HM-003` before Phase 3 UI implementation).

---

## 1. Observed Visual Design Language

Across the four supplied mockups, the visual direction aligns cleanly with `docs/01-product-requirements.md` §3 ("white/warm-neutral backgrounds, dark navy typography, restrained accent, generous whitespace and clear CTAs"):

- **Surfaces & Palette:**
  - Warm parchment/ivory canvas (`#F7F5F0` / `#FAF9F6`) with crisp white cards (`#FFFFFF`) and subtle neutral borders (`#E5E7EB`).
  - Primary brand ink & action surface: Deep Navy (`#0F2342` / `#13294B`) for headings, primary CTAs, and active navigation states.
  - Accent: Muted Gold/Ochre (`#C5A059` / `#B8934A`) for logo emblem, hero underline accents, MARN badge borders, and secondary highlights.
  - Semantic status pills (Admin Command Center): Amber (`Pending Review`), Emerald (`Verified` / `Secure`), Orange (`Incomplete`), Blue (`Approved`).
- **Typography:**
  - Editorial serif headings (e.g., Playfair Display / Georgia / Newsreader style) paired with clean geometric sans-serif body/UI text (Inter / Plus Jakarta Sans style) for high trust and readability.
- **Brand Header & Trust Elements:**
  - Top navigation: `HAMZ MIGRATION` emblem + `Home`, `Our Services`, `Visa Pathways`, `About Us`, `Contact` + prominent `MARN 2619642` Australian Registered Migration Agent badge.

---

## 2. Screen-to-Route Mapping

| Mockup File | Target Surface | Proposed Route(s) | Key UX Patterns Observed |
|---|---|---|---|
| `home.jpeg` | Public Website | `/` | Hero with Australia map motif + consultation photo, dual CTAs (`Book Consultation`, `View Visa Options`), 4-card Visa Pathways grid (`189`, `190`, `482`, `500`), MARN trust badges |
| `schedule.jpeg` | Public / Booking Flow | `/book-consultation` | 4-step stepper, Consultant bio card (`Hamza Khan · MARN 2619642`), dual-timezone selector & slot grid displaying **both PKT (`Asia/Karachi`) and AEST/AEDT (`Australia/Melbourne`)** |
| `app.jpeg` | Mobile Responsive Booking | `/book-consultation` (mobile viewport) | Compact mobile header, live `Your Location (PKT)` vs `Australian Destination (AEST)` with `+1d` day-rollover indicator, calendar + dual-TZ slot buttons |
| `command center.jpeg` | Consultant Admin Portal | `/admin/dashboard` | Left dark-navy sidebar (`Dashboard`, `Applications`, `Appointments`, `Client Document Vault`, `Audit Logs & Security`, `Settings & Staff`), top search + notification + agent badge + logout, 4 KPI cards, Recent Applications table, Today's Upcoming Consultations (PKT/AEST), session/region status footer |

---

## 3. Conflicts Between Reference UI & Engineering Specs (Requiring Owner Resolution)

| Conflict ID | Observed in `reference_ui/` | Conflict with `docs/` | `ODR-001` Status & Required Alignment |
|---|---|---|---|
| **UIC-01** | `command center.jpeg`: `"Cloudflare WAF Active"` | `docs/02`, `docs/03`, `docs/07` specify **AWS CloudFront + AWS WAF** | **`ADR-015` APPROVED IN PRINCIPLE (`ODR-001`):** Use **AWS CloudFront + AWS WAF**; Cloudflare is **not approved**. Update dashboard integrity widget label accordingly. |
| **UIC-02** | `schedule.jpeg`: Step 3 `"Secure Document Upload"` inside public booking stepper | `docs/01` §5, `docs/06`, `docs/09` forbid unauthenticated public document uploads | **`ADR-016` APPROVED IN PRINCIPLE (`ODR-001` — CRITICAL):** Public document uploads are **prohibited**. Remove Step 3 upload from public booking and route uploads exclusively through authenticated `/portal/documents`. |
| **UIC-03** | `schedule.jpeg`: `"Confirmation sent via Email & WhatsApp"` | `docs/01`, `decisions.md` (`ADR-007`), `docs/10` do not authorize WhatsApp | **`ADR-007` APPROVED IN PRINCIPLE (`ODR-001`):** **Amazon SES email-only** in Release 1; WhatsApp is excluded unless separately approved. Update booking copy to Email confirmation only. |
| **UIC-04** | `home.jpeg`: Subclass 482 labeled `"Temporary Skill Shortage Visa"` | Australian migration framework replaced TSS 482 with **Skills in Demand** visa (`docs/10` §7 requires accurate legal content) | **OUTSTANDING (`HM-003`):** Registered Migration Agent / owner must verify and approve updated Subclass 482 naming and all visa pathway descriptions. |
| **UIC-05** | `schedule.jpeg`: Static `"AEST / AEDT - UTC+10/11"` label | `docs/08` §6 prohibits fixed offsets and requires date-specific IANA DST display | **REQUIRED ALIGNMENT:** Compute and render exact zone abbreviation (`AEST` vs `AEDT`) for the selected date using IANA `Australia/Melbourne` and `Asia/Karachi`. |
| **UIC-06** | `command center.jpeg`: Sidebar omits `Enquiries`, `Assessments`, `Cases`, `Tasks`, `Reports`, `Messages` listed in `docs/01` §8 | `docs/01` §8 specifies fuller operational sections | **PHASE 3/5 UI SCOPE:** Group `Enquiries` / `Assessments` / `Cases` cleanly in the admin sidebar while keeping `ADR-005` focused MVP scope. |
