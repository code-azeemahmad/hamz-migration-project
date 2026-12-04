# 17. UI/UX Redesign — Final Report (`HM-033`, `ODR-009`)

**Date:** 2026-12-05 · **Scope:** public website, applicant portal, staff workspace · **Environment:** local only, synthetic data (`ODR-006`); nothing deployed.
**Spec:** design system and patterns in `docs/15` §4; owner decisions in `ODR-009` (`decisions.md`).

## 1. Summary

The site moved from a navy prototype look to the forest-green HAMZ Migration design system and was rebuilt around what each kind of user needs to do:

- **Visitors** can tell who the agent is, what they help with and how to book. Internal codes, "preview" marks and demo links are gone. Placeholder pages are now full pages with draft copy, each clearly marked as a draft.
- **Applicants** open the portal to four answers: what we need from you, where things stand (in plain words), the next consultation and recent updates.
- **Staff** work in consistent, sortable, paged tables with filters. Every section and every case has its own URL. Actions that are hard to undo ask for confirmation first.

No backend or API contract changed, and no new dependency was added. Where the interface needs something the API cannot do yet, it is listed in §6 rather than faked.

Delivered in five phases, each tested and committed on its own branch, then merged into local `main` (2026-12-05):

| Phase | Commit | Content |
|---|---|---|
| 1 Foundations | `6d1768c` | Tokens, focus ring, reduced motion, form primitives, `ConfirmDialog`, live regions |
| 2 Public site | `23a384d` | Header and menu, footer, homepage, 7 content pages, 3-step booking, forms |
| 3 Applicant portal | `a186662` | Workspace shell and phone drawer, URL sections, overview, status wording |
| 4 Staff workspace | `2d6fe75` | Tables, paging, filters, confirmations, status colours, review queue file |
| 5 Validation | this report | Full re-test on merged `main`, accessibility checks, auth page headings |

## 2. Audit findings and what was done

Problems found in the audit of 2026-12-04, most severe first.

| # | Problem (who it hurt) | Heuristic / WCAG | Resolution |
|---|---|---|---|
| P0-1 | Visitor pages showed internal codes (ADR/ODR/HM/LBV, "MOCK-BOOK", "fail-closed", "GiST") and a "Local UI Preview" strip with links into the portal and admin prototypes (visitors) | Match with the real world; trust | Removed everywhere; a test checks the public pages for internal codes. `noindex` kept, plus one "not yet launched" note |
| P0-2 | Booking ended on a fake confirmation ("Confirm Preview Slot", MOCK reference) and showed sample times when the API had not answered (visitors) | Visibility of system status; no fabricated function | 3-step flow on live data only, ending in "Review and sign in to confirm"; the portal completes the booking |
| P0-3 | No skip link; the mobile menu could not be closed with Escape and did not return focus; header and footer links had no focus style; weak 40 % gold focus ring (keyboard and screen-reader users) | WCAG 2.4.1, 2.4.3, 2.4.7, 2.1.2 | Skip links on all layouts; disclosure menu and modal drawer with Escape and focus return; one solid 2 px focus ring |
| P0-4 | Staff lists silently stopped at 100 rows (staff) | Visibility of system status | Paging, 25 rows per page; overview counts show "100+" when a list is full |
| P0-5 | No confirmation before accepting documents, changing enquiry status, cancelling tasks, processing the email queue or signing out everywhere (staff, applicants) | Error prevention | `ConfirmDialog` on each, with danger styling where the action closes something |
| P1-1 | Workspace sections had no URL: reload went back to the overview, Back left the app, nothing could be bookmarked or opened in a new tab (all signed-in users) | User control and freedom | `?section=` for both workspaces, `?case=<id>` for staff; navigation items and case references are real links |
| P1-2 | On phones the workspace sidebar stacked above the content (signed-in users on phones) | Flexibility; WCAG 1.4.10 reflow | Top bar plus modal drawer below `lg`; tables scroll inside their own region, never the page |
| P1-3 | Applicants saw only a status code, with no meaning, history or next step (applicants) | Recognition rather than recall | Overview built around four questions; plain-language status, four-stage progress, "what happens next" marked as general guidance |
| P1-4 | 7 placeholder pages and dead `/services#…` links; no booking button or sign-in link in the desktop header (visitors) | Consistency; findability | Full draft pages with real anchors; "Sign in" and "Book a consultation" in the header on every screen size |
| P1-5 | Headings skipped levels; most portal and staff sections had no `h1`; sign-in, register and forgot-password pages had no `h1` (found in phase 5) (screen-reader users) | WCAG 1.3.1, 2.4.6 | Each section title is the page `h1`, with cards as `h2`; auth titles are `h1`; checked automatically on 28 pages |
| P2-1 | Navy palette, stray hex colours and raw Tailwind palette classes; no radius tokens (everyone) | Consistency and standards | Forest-green tokens; 133 raw classes and all hex colours replaced; contrast of every text pair tested |
| P2-2 | Mixed cards and tables, with status colours chosen per screen (staff) | Consistency | One `DataTable`; one status-colour map; "Staff only" and "Client sees" badges with different shapes and icons |
| P2-3 | Text as small as 10–11 px; inconsistent form controls without hints or error summaries (everyone) | Readability; WCAG 3.3.1–3.3.3 | Minimum 12 px; `Field` primitive (label, hint, error, `aria-describedby`, `aria-invalid`), error summary with focus on the first error |
| P2-4 | Unused API filters: client-visible status, appointment consultant and date range (staff) | Flexibility and efficiency | Wired into the case and appointment filters |
| P2-5 | Notifications could not be cleared in one go and did not lead anywhere (applicants) | Efficiency | "Mark all as read"; a link to the related section |
| P3-1 | Reviewers had to open the case to see an uploaded file (staff) | Efficiency | The review queue shows the file, its scan result and a Download link (access checked and logged) |

## 3. Main design decisions and why

- **Same token names, new values.** `--hm-*` names were kept and their values replaced, so every component changed colour at once with no per-screen edits. Muted text uses a darker slate (`#5E6B64`) than the brand slate, which fails AA on sage fills.
- **Native elements first.** Menus, the drawer and confirmations use native `<dialog>` and disclosure buttons. The browser then handles focus trapping, inert backgrounds and Escape, which is more reliable than custom scripting.
- **The URL is the state.** Sections and open cases live in the query string. Reload, Back, bookmarks and "open in new tab" therefore all work. The server still checks access for every id.
- **Action first in the portal.** "What we need from you" comes before status, because it is the only part an applicant must act on. When there is nothing to do, the page says so plainly.
- **Plain-language status, labelled as general.** Each client-visible status has a summary and a "what happens next" text, marked "General guidance. Your agent will confirm the details." This avoids reading as advice on a specific case.
- **Honest paging.** The API returns no totals, so the lists ask for one extra row to know whether a next page exists. Sorting is labelled as applying to the current page only.
- **Confirm only what is hard to undo.** Ordinary sign-out and other routine changes do not ask. Accepting, closing, cancelling, sending email and signing out everywhere do.
- **Drafts are visible as drafts.** Every page with unreviewed wording carries a "Draft — awaiting review" badge. There are no invented claims, statistics or testimonials.

## 4. Validation (merged `main`, 2026-12-05)

| Check | Result |
|---|---|
| Backend pytest on `hamz_test` (migration role and app role, as in `create_local_test_db.sh`) | 143/143 |
| ruff, ruff format, mypy | clean |
| Frontend tsc, ESLint | clean |
| Vitest | 124/124 (68 before the redesign) |
| BFF integration on `hamz_test` | 57/57 |
| Playwright (Chromium) | 21/21; the 18 pre-phase-5 specs passed twice in a row before the 3 accessibility specs were added |
| `next build` | passes |

**What the browser tests cover:**
- public navigation and the phone menu;
- no sideways scrolling on six public pages and on the staff tables;
- the booking hand-off into the portal;
- messaging between applicant and staff, with internal notes kept separate;
- staff assessment answers;
- portal URL sections, reload, Back and heading focus;
- the phone drawer, which keeps focus off the page behind;
- staff case links, sorting and reload.

**Accessibility checks:**
- **Colour contrast:** every text and background pair in `tokens.css` is tested against WCAG AA (`tests/design-tokens.test.ts`).
- **Structure** (`e2e/accessibility.spec.ts`), run on 14 public pages, 7 portal sections, and 6 staff sections plus a case. Each page is checked for:
  - a page language;
  - exactly one `h1`;
  - no skipped heading levels;
  - alt text on images;
  - a label on every form control;
  - a name on every link and button;
  - unique ids.

  This check found the missing `h1` on the sign-in, register and forgot-password pages; fixed in this phase.
- **Unit tests** cover:
  - labels and errors (`Field`);
  - dialog focus and Escape;
  - live regions;
  - the menu and drawer keyboard behaviour;
  - `aria-current`, `aria-expanded` and `aria-sort`;
  - names that include the item (for example "Accept Passport bio page").

**Manual review:** desktop (1280 px) and phone (390 px) screenshots of the public site, portal overview, phone drawer and staff tables.

**Not covered yet (needed before launch):**
- real screen readers (NVDA, JAWS, VoiceOver);
- Firefox and Safari/WebKit (Playwright runs Chromium only);
- real phones and tablets;
- 200 % and 400 % zoom on every page;
- an `axe-core` or Lighthouse pass;
- usability sessions with real applicants and consultants.

## 5. Remaining issues

**Needs the owner or practice:**
- **Draft wording to review:**
  - visa, study, ART and appeals, and about pages;
  - privacy, terms and disclaimer (legal review: `LBV-09`–`LBV-14`);
  - consent text on forms;
  - case-status wording (`lib/utilities/case-status.ts`).
- **Testimonials:** none are shown. Add them only if genuine and authorised.
- **The earlier design canvas** shows the planned direction. Where the built screens differ, the code and `docs/15` §4 are the reference.

**Interface gaps (local, no approval needed):**
- Staff **Messages** and **Appointments** remain card lists. Appointments carry per-row outcome forms, so moving them into `DataTable` needs a row-action design.
- The **audit log** is a plain table of the latest 50 events, limited by the API (§6).
- **Applicant MFA enrolment screen** (`HM-030`); **public rate limiting and bot protection** (`HM-031`, P0 before launch). Both are outside this redesign.

## 6. API dependencies (documented, not built)

From `docs/15` §4.6:

| Need | Effect today | Suggested API change |
|---|---|---|
| List totals for cases, enquiries, documents | No "page 2 of 7"; overview counts stop at "100+" | `total` in list responses, or count endpoints |
| Server-side sort | Column sort covers the current page only | `sort` / `order` query parameters |
| Document-request filters and paging | Review queue loads every request and filters in the browser | `status`, `limit`, `offset` on `GET /admin/documents/requests` |
| Request → uploaded file | Queue looks the file up through `document_request_id` (up to 100 documents per applicant) | `document_id` on the request, or a filter by request |
| Audit-log filters and paging | Fixed latest 50 events | Actor, action, resource and date filters; paging |
| Appointment paging and search | Whole range loads; no search by applicant | `limit`/`offset`; applicant search |
| Bulk notification read | One request per notification | `POST /applicant/notifications/read-all` |
| Notification target | Link chosen from the template, not the item | `related_entity_type` / `related_entity_id` |
| Bulk staff actions | One enquiry or task at a time | Bulk status and assignment endpoints |

## 7. Recommended next steps

1. Owner review of the draft wording and status texts (§5). Then remove the draft badges page by page.
2. Accessibility acceptance:
   - add `axe-core` to the Playwright run (a new dev dependency, so owner approval is needed);
   - test with NVDA and VoiceOver;
   - add Firefox and WebKit projects to Playwright.
3. The backend items in §6, starting with list totals and the document-request filter, which have the most effect for staff.
4. Short usability sessions (5 applicants, 2–3 consultants) on the overview, booking and review queue. Measure task completion and time.
5. Consider a staff search across applicants, cases and enquiries, and saved filters per consultant.
