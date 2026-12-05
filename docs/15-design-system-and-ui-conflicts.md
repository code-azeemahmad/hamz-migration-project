# Reference UI Design System & Specification Conflicts (`Phase 1`)

**Source Artifacts:** `reference_ui/home.jpeg`, `reference_ui/app.jpeg`, `reference_ui/schedule.jpeg`, `reference_ui/command center.jpeg`  
**Status:** Phase 1 Design Baseline (`PROPOSED` — requires owner approval in `HM-002` / `HM-003` before Phase 3 UI implementation).
**Update 2026-12-04 (`ODR-009`):** the palette in §1 (navy) is superseded by the forest-green design system in §4, which is what the code now uses.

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

---

## 4. Design System (2026-12-04, `ODR-009`, `HM-033`)

Final report with audit findings, decisions, validation and remaining work: `docs/17-ui-ux-redesign-report.md`.

Source of truth for colours: `frontend/styles/tokens.css` (CSS variables `--hm-*`), mapped into Tailwind in `frontend/styles/globals.css` (`@theme inline`). Components use the variables (`bg-[var(--hm-primary)]`); raw Tailwind palette classes (`red-*`, `slate-*` …) and hard-coded hex values are not used in components. `tests/design-tokens.test.ts` reads `tokens.css` and fails if any text pair drops below AA.

### 4.1 Colour

| Token | Value | Use | Contrast |
|---|---|---|---|
| `--hm-primary` | `#173D32` forest | primary buttons, links, active nav, headings (`--hm-ink-primary`), focus ring | white on it 12:1 |
| `--hm-primary-hover` | `#102C25` deep green | hover, staff sidebar, footer | white on it 14.9:1 |
| `--hm-gold` | `#B99A62` | **decoration only** (rules, icons, emblem) | 2.7:1 on white: never text |
| `--hm-gold-deep` | `#7A5F2E` | gold-toned text on light surfaces | 6:1 on white |
| `--hm-gold-soft` | `#D9C7A0` | gold text, borders and focus ring on green; gold button fill | 7.2:1 on primary |
| `--hm-bg-canvas` | `#F8F7F2` ivory | page background | body text 13.6:1 |
| `--hm-bg-surface` | `#FFFFFF` | cards, tables, dialogs | |
| `--hm-bg-subtle` | `#F3F2EC` | quiet fills, hover | |
| `--hm-sage` / `--hm-bg-muted` | `#E7EDE7` | selected rows, table heads | |
| `--hm-ink-body` | `#202B26` | body text | |
| `--hm-ink-muted` | `#5E6B64` | hints, metadata | ≥ 4.7:1 on every light surface |
| `--hm-slate` | `#66736C` brand slate | icons, large text only | 4.6:1 on ivory but 4.2:1 on sage: not for small text on fills |
| `--hm-border-subtle` | `#E7E7E1` | dividers, card edges | |
| `--hm-border-strong` | `#8C968F` | form control borders | 3:1 on white (WCAG 1.4.11) |

Status sets (foreground / background / border, all ≥ 4.5:1 for text on fill and on white): success `#1F6B45/#E3F1E8/#A9D2B8`, warning `#8A4F0E/#FBEEDC/#E9C48F`, danger `#A6322A/#F8E4E1/#E3AAA2` (button hover `#8A2921`), info `#2C5C8A/#E2ECF5/#A9C3DC`. A status is always shown with words, never colour alone.

### 4.2 Type, shape, focus, motion
- Headings Playfair Display (500–700); body and UI Inter (400–700). Both self-hosted via `@fontsource` (no external font requests).
- Radius `--hm-radius-sm/md/lg` = 6 / 10 / 14 px. Shadows `--hm-shadow-card`, `-card-hover`, `-overlay` (green-tinted, low opacity).
- **Focus:** one global `:focus-visible` style, a 2 px solid forest outline with a 2 px offset. Inside `.hm-on-dark` containers it switches to gold-soft. Components must not remove outlines.
- `prefers-reduced-motion` turns off smooth scrolling and shortens animations and transitions.
- `.hm-skip-link` class for "Skip to main content" (wired into layouts in later phases).

### 4.3 Components (`frontend/components/ui/`)
- **Button** variants `primary`, `secondary`, `gold`, `danger`, `ghost`, `link`; sizes `sm/md/lg` = 40 / 44 / 48 px tall (touch target ≥ 44 px for default size); `loading` sets `aria-busy` and disables.
- **Badge** variants `neutral`, `primary`, `gold`, `success`, `warning`, `danger`, `info`, `internal` (dark, for "Staff only" items), `placeholder`.
- **Field / Input / Select / Textarea / Label** (`field.tsx`): every control has a visible label; `Field` connects hint and error through `aria-describedby` and sets `aria-invalid` on error; controls are ≥ 44 px tall with a 3:1 border.
- **ConfirmDialog** (`dialog.tsx`): native `<dialog>` with `showModal()` (focus trapped, page behind inert), named by its title, described by its body, focus starts on "Go back" and returns to the trigger; Escape cancels unless busy. Tone `danger` for destructive actions.
- **NoticeBanner** (`components/workspace/workspace-ui.tsx`): keeps a `status` and an `alert` live region mounted at all times, so screen readers announce results reliably, and scrolls the message into view.

- **ChoiceGroup / ChoiceCard** (`choice.tsx`, phase 2): single-choice groups as native radios in a `<fieldset>` with a `<legend>`; cards show the selection with a 2 px forest border on sage and keep the focus ring on the card. Used for the booking steps.

### 4.4 Public site patterns (phase 2)
- **Header:** logo; main navigation (Services, Study in Australia, ART & appeals, About, Contact) from `xl` up with `aria-current="page"`; "Sign in" and "Book a consultation" from `sm` up. Below `xl` a disclosure menu (WAI-ARIA disclosure pattern: `aria-expanded`, Escape closes and returns focus to the button, choosing a link closes it). A modal focus trap is not used because the menu is an inline panel, not a dialog.
- **Homepage hero:** headline, two calls to action and, beside them (below them on phones), the agent's card (`components/public/consultant-hero-card.tsx`): the owner-supplied portrait (`LBV-02`) in a dark frame fading to deep green, a gold rule, then name, title, MARN and office address (`LBV-03`, `LBV-04`). It replaced the decorative Australia map on 2026-12-05: a face and a checkable registration do more for trust than an illustration, and the map's "PKT ↔ AEST / AEDT" label was jargon. The image is loaded with priority and a fixed aspect ratio, so the layout does not move while it loads.
- **Skip link** to `<main id="main">` in the public layout.
- **Footer:** Services, Practice and Contact columns (`h2`), `tel:`/`mailto:` links, a Legal navigation, the general disclaimer and "This website is not yet launched". No demo or prototype links.
- **Information pages** (`components/public/content-page.tsx`): h1, intro, a visible "Draft — awaiting review" badge and note, an "On this page" list for longer pages, sections with anchors, and a booking side panel. External links open in a new tab and say so to screen readers.
- **Forms:** visible labels in sentence case, "(optional)" instead of asterisks, hints and errors tied to the control, one error summary on submit and focus on the first field with a problem, focus moved to each new step's heading in multi-step flows.
- **Booking times (HM-034):** day cards show the number of free times, and empty days are greyed out and disabled. A "Next available" button sits above the days. Each time card shows the chosen clock in bold, the other clock beneath it, and, outside comfortable hours on the other side, a warning line with an icon ("Early morning there"). The text carries the meaning, not the colour alone. Times are grouped Morning / Afternoon / Evening (`role="group"`). Each card's accessible name reads both clocks and the warning. Rules: `docs/08` (choosing a time).
- **Visitor copy:** no internal codes (ADR/ODR/HM/LBV), no "preview", "mock" or "placeholder" wording; `tests/homepage.test.tsx` checks every public page for these.

### 4.5 Workspace shell, portal and staff (phases 3 and 4)
- **Shell** (`components/workspace/workspace-shell.tsx`, shared by `/portal` and `/admin`): fixed sidebar from `lg`; below `lg` a top bar with "Open menu" and the current section, and the same navigation in a modal drawer (native `<dialog>`: page behind inert, Escape or backdrop closes, focus returns to the menu button). Navigation items are links (`/portal?section=documents`), so they open in new tabs; counts are read out ("Documents, 1 requested"). Skip link to `#workspace-main`. After a section change, focus moves to that section's `h1`.
- **Headings:** each section's title (`SectionHeader`) is the page `h1`; cards directly under it use `CardTitle as="h2"`.
- **URL state** (`lib/hooks/use-search-param.ts`): `?section=` for both workspaces and `?case=<id>` for the open staff case; reload, bookmarks and Back/Forward work. Unknown sections, and sections the user may not open, fall back to the overview; ids in the URL only choose what to show, the server still checks access.
- **Portal overview:** answers four questions in order of need: *What we need from you* (open document requests, unread messages; "Nothing right now" otherwise), *Where things stand* (plain-language status, four-stage progress, "What happens next" marked as general guidance), *Your next consultation*, *Recent updates* (last three client-visible events). Status wording lives in `lib/utilities/case-status.ts` (draft, awaiting the practice's review); `tests/case-status.test.ts` checks it covers every backend `CaseClientStatus`.
- **Confirmations:** "Sign out of all devices" asks first (`ConfirmDialog`, danger). Ordinary "Sign out" does not, because it is easy to undo.
- **Notifications:** "Mark all as read", and a link to the related section by template (appointments, documents, messages).
- **Staff lists (phase 4):** cases, enquiries and the document list use `DataTable` (`components/ui/data-table.tsx`): a real table with caption, column headers and a row header; sortable headers are buttons that set `aria-sort`; on narrow screens the table scrolls sideways inside a focusable, `relative` region (absolutely positioned screen-reader text otherwise widens the page). Enquiry details open in a row below the name (`aria-expanded`). Case references are links (`/admin?section=cases&case=<id>`), so they open in new tabs; opening a case moves focus to its title, and "All cases" returns focus to the list heading.
- **Paging:** 25 rows per page with Previous / Next (`components/ui/pagination.tsx`, `lib/hooks/use-paged-query.ts`). The list endpoints return no total, so each request asks for 26 rows: a 26th row means there is a next page. Changing a filter returns to page 1. Lists are newest first (server order); sorting a column reorders the current page only, and the page says so.
- **Filters added from existing API parameters:** cases by what the client sees (`client_visible_status`); appointments by consultant (`consultant_user_id`, shown when more than one consultant is visible) and by range (today onwards, next 7 / 30 days, before today, all; `from_date` / `to_date`).
- **Status and visibility badges:** `StatusBadge` takes its colour from one map (`lib/utilities/status-tone.ts`: needs action = warning, in progress = info, done = success, failed or stopped = danger); `tests/status-tone.test.ts` checks every mapped value is a real backend value. `VisibilityBadge` marks "Staff only" (dark, lock) versus "Client sees" (gold, eye).
- **Confirmations (phase 4):** accepting a document, changing an enquiry's status, cancelling a task and processing the email queue now ask first (`ConfirmDialog`; "danger" tone for closing or marking spam and for cancelling). Rejecting a document already required a reason; appointment outcomes already required a reason.
- **Document review queue:** each item shows the uploaded file with its scan status and a Download link (the staff download route, which re-checks access and logs the download), so reviewers can check it without opening the case.
- **Overview counts:** lists load at most 100 rows, so a full list reads "100+" instead of a wrong exact number.

### 4.6 API dependencies found (not built; documented for the backend)
- **Mark all notifications read:** no bulk endpoint; the portal calls `POST …/notifications/{id}/read` for each unread item (stops at the first failure and says how many were marked).
- **Notification target:** notifications store no link to their item; the portal maps the template to a section. A `related_entity_type/id` field would allow direct links.
- **List totals (phase 4):** cases, enquiries and documents return no total count, so paging cannot show "page 2 of 7" and overview counts stop at "100+". A `total` (or a count endpoint) would fix both.
- **Server-side sort:** lists are always newest first; column sorting covers the current page only. A `sort` / `order` parameter is needed to sort the whole list.
- **Document requests:** `GET /admin/documents/requests` has no status filter or paging, so the review queue loads every request and filters for `RECEIVED` in the browser. Requests also do not reference their uploaded file; the queue finds it through `document_request_id` on the applicant's documents (up to 100).
- **Audit log:** fixed to the latest 50 events, with no filters (actor, action, resource, date) or paging.
- **Appointments:** no paging or search by applicant name.
- **Bulk actions:** none (e.g. assign or close several enquiries at once).

### 4.7 Rules for new UI
- Use tokens, never raw hex or Tailwind palette colours.
- Small text on sage or subtle fills uses `--hm-ink-muted`, not `--hm-slate`.
- Gold is never body text on light backgrounds; use `--hm-gold-deep`.
- Destructive or hard-to-undo actions use `variant="danger"` and, from Phase 3, a `ConfirmDialog`.
