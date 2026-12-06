# Changelog

All notable documentation and project changes should be recorded here.

## 2026-12-06 (HM-039: consultant hours and SES production access)
- **Consultant hours screen:** a "My consultation hours" panel in Staff workspace → Appointments, for consultants. It sets weekly hours and time off through the existing owner-scoped `/consultant/availability` and `/consultant/blackouts` API, using new BFF routes under `/api/admin/{availability,blackouts}`. Public booking offers slots only inside these hours.
- **BFF proxy:** a backend `204 No Content` is now passed through as an empty 204. Before, `NextResponse.json` threw, so every proxied DELETE failed.
- **SES:** production access requested 2026-12-06 (transactional, under 200 a day); status PENDING with AWS.
- **Restore drill (AWS-09):** PITR to `hamz-restore-drill`, usable in 10 min 14 s, schema and counts identical, append-only grants intact, instance deleted. GuardDuty tagged an EICAR test object `THREATS_FOUND` and a clean one `NO_THREATS_FOUND` within ~10 s; both test objects deleted. Evidence: `docs/evidence/aws/acceptance-and-restore-2026-12-06.md`.
- **Tests:** frontend Vitest 208 passed.

## 2026-12-06 (HM-039: staff bootstrap and first sign-in MFA)
- **`backend/scripts/bootstrap_staff.py`:** creates or updates a staff user (super admin, consultant, operations, document manager) and emails a single-use set-password link. It is safe to re-run, refuses applicant accounts, writes an audit record and prints nothing secret. Runbook §0.10.
- **First sign-in MFA enrolment:** the login response has `mfa_enrollment_required`. The new `MfaEnrollmentForm` shows the setup key, confirms a code and shows the recovery codes once. Before this, staff had no way to set up MFA in the UI.
- **SEC-42 (High) fixed:** a password-only session could replace an existing authenticator and get an MFA-verified session. Enrolment from such a session is now allowed only when the account has no authenticator.
- **Fix (same day):** the script's random starting password now always meets the strength policy (first production run failed before writing anything).
- **Production:** owner account (super admin + consultant) created with the script; the first set-password email was denied by SES (sandbox recipient authorisation), fixed in the host IAM policy and resent, delivered.
- **Tests:** backend 348 passed on `hamz_test`; frontend Vitest 200 passed.

## 2026-12-06 (Production deployment, `ODR-011`)
- **AWS (account `2681····1408`, ap-southeast-2):**
  - Terraform bootstrap (state bucket and KMS) and prod applied in stages;
  - the domain moved to `hamz.azeemahmad.me`;
  - no other resources destroyed.
- **Database bootstrap:** `hamz_migration` owns the database; `hamz_app` gets DML only. Settings are in Parameter Store, with a newly generated production key ring.
- **GitHub:**
  - `production` environment (required reviewer, `main` only);
  - deploy variables set;
  - GHCR packages private.
- **Fixes found while deploying** (PRs #5–#10):
  - short-lived GHCR pull token;
  - `fail-fast` off for the release jobs;
  - Caddy CVEs cleared;
  - configurable `EMAIL_SENDER`;
  - immutable GitHub OIDC subject;
  - Caddy DNS-01 zone pinned, with a fixed propagation delay;
  - longer smoke-test wait.
- **Deploy:** release `7529e68` is live. HTTPS smoke tests pass; direct requests to the server are blocked; CSP and HSTS are on.

## 2026-12-06 (WP14D remediation and WP14E re-review; local, $0)
- **WP14D** (owner-authorised; branch `fix/wp14d-env-and-keys`):
  - SEC-41: the runtime image defaults to `ENVIRONMENT=production`, so it fails closed with no parameters.
  - SEC-05: `MultiFernet` key ring (`ENCRYPTION_KEYS`, newest first) with startup validation, and `scripts/rotate_encryption_keys.py` (dry run, batches, verification pass).
  - SEC-04: the production KMS key must be an ARN.
- **WP14E independent re-review:** READY WITH CONDITIONS (`WP14E_INDEPENDENT_REREVIEW.md`). Conditions C1, C2 and L1–L4 are addressed:
  - rotation waits for locked rows instead of skipping them, and verifies at the end;
  - setting values are no longer echoed in errors;
  - keys are compared by decoded bytes;
  - `ipaddress`-based loopback check;
  - runbook §0.9 covers rotation and rollback to pre-WP14D images.
- **Tests:** backend 344 passed on `hamz_test`; ruff and mypy clean.
- **Caddy image:** plugin module path corrected and plugin versions pinned (`feat/aws-ghcr-cicd`). Image builds and `caddy validate` passes.
- **Owner decisions recorded** (`GOVERNANCE_DECISION_PROPOSAL_ODR-011.md` §D): create a dedicated `hamz-prod` project, authorise WP14D, authorise the Git pushes and PRs.

## 2026-12-06 (AWS transition preparation, owner directive; local, $0; nothing created in AWS)
- **Scope:** owner directive for the AWS transition. The owner chose "verify account after login", "independent review first, no AWS spend" and "branch + PR". Work is on branch `feat/aws-ghcr-cicd` (not committed, not pushed). No AWS resources were created and no AWS API calls were made.
- **Independent security review (WP14C):** `WP14C_INDEPENDENT_REVIEW.md`.
  - Verdict **NOT READY**: SEC-05 FAIL, new SEC-41 (High), and conditions on SEC-01, SEC-02 and SEC-04.
  - SEC-03 PASS.
  - Only the database-free tests could run (34 passed, 8 skipped; Vitest safe-redirect 25 passed).
- **GHCR replaces ECR (proposed `ODR-011`):**
  - `release.yml`: native arm64 images (`hamz-api`, `hamz-worker`, `hamz-web`, `hamz-caddy`); a Trivy scan blocks publishing; SBOM, provenance and GitHub attestation; `sha-<commit>` tags; release manifest; fails if a package is public.
  - `deploy.yml`: manual, `production` environment, OIDC; checks the commit is on `main`, resolves digests, verifies attestations, runs SSM Run Command; rollback action.
- **`deploy/deploy.sh` (rewritten):**
  - release-file validation;
  - `ENVIRONMENT=production` guard (SEC-41);
  - pre-checks;
  - temporary GHCR login from an SSM SecureString;
  - pull by digest;
  - DB check, then migrate with `hamz_migration`;
  - health checks on all four services, API readiness;
  - HTTPS smoke test with a direct-origin `403` check;
  - last-known-good record and deployment log.
- **`deploy/rollback.sh`:** new; never downgrades migrations.
- **Prod Compose:** images pinned by digest.
- **`ci.yml`:**
  - actions pinned to SHAs (SEC-38);
  - Ruff format, pip-audit, npm audit;
  - Docker build of all images, shellcheck;
  - Terraform validate for both roots.
- **Terraform restructured** into `bootstrap/` (remote state: SSE-KMS, versioned, S3-native lock), `envs/prod/` (partial S3 backend) and 11 modules. Changes:
  - two public subnets in two AZs;
  - ECR removed;
  - deploy role reduced to `ssm:SendCommand` on the host;
  - host egress narrowed to TCP 443 plus 5432 to the DB;
  - `prevent_destroy` on the document bucket and KMS key;
  - bucket-policy exception for the GuardDuty validation object.

  `terraform validate` passes for both roots; trivy findings are triaged in `infra/terraform/README.md`.
- **Memory:** about 438 MiB peak for the app containers under 40 VUs, so t4g.small is sufficient (`docs/evidence/aws/memory-rehearsal-2026-12-06.md`).
- **AWS identity (after `aws login`):** profile `hamz-prod` is account `2681····1408`, the **organisation management account**. SCPs do not apply to it, and there is no dedicated HAMZ account. AWS MCP was repointed to `hamz-prod` and connects. Report: `AWS_DISCOVERY_REPORT_2026-12-06.md`.
- **Cost model (Price List API):** ≈ US$50.57/month baseline. CloudFront Pro (≈ 65.57) or t4g.medium (≈ 66.05) would exceed US$60 (`docs/14` §0A).
- **Docs:** `docs/11` §0; `docs/13` §0.1 (required parameters), §0.7 (GHCR credential and rotation), §0.8 (deploy and rollback); `infra/terraform/README.md`; `GOVERNANCE_DECISION_PROPOSAL_ODR-011.md`.

## 2026-12-05 (Phase 7 — Testing and hardening, local, $0; `ODR-010`)
- **Scope (owner, ODR-010):** all local, no-cost Phase 7 work; bot protection without a CAPTCHA; load targets recorded as PROPOSED. Each work package was tested and committed on its own branch and merged into local `main` (not pushed).
- **Permission matrix and CSRF coverage (`HM-035`):** every API route must have a declared access policy, is called as 8 actors, and is probed for object-level isolation; every state-changing route must depend on `require_csrf` or be on a reviewed pre-session list (FastAPI and BFF). **Found and fixed:**
  - `SEC-30`: consultants could list, create and edit tasks on cases not assigned to them; task create accepted a mismatched applicant.
  - `SEC-31`: consultant availability rules and blackouts were never saved.
  - The assigned consultant could not open case-less documents.
  - `SEC-40`: production settings accepted loopback/HTTP origins, and the BFF trusted `localhost:3000` in production builds.

  Sweep endpoints are now local/test only.
- **Rate limiting and bot protection (`HM-031`, layer 2):** migration `0013` `rate_limit_events` (keyed HMAC, no raw IP or email, 24 h prune); limits on public forms, auth flows, messages, uploads, booking and enquiries; `429` + `Retry-After`; failed MFA attempts throttled (`SEC-32`: TOTP brute force was unbounded); honeypot and minimum fill time with decoy success.
- **CSP and headers (`HM-036`):** per-request nonce CSP on every page, dynamic rendering, `X-Frame-Options: DENY`, COOP/CORP, API `no-store`.
- **Uploads and sessions:** found and fixed `SEC-34`:
  - documents with non-ASCII names could not be downloaded (500);
  - right-to-left override and control characters were kept in stored names.

  `Content-Disposition` now follows RFC 6266. Caddy and the BFF cap request bodies at 26 MB. Session evidence tests added.
- **Load testing (`HM-037`):** `loadtest/` k6 harness (Docker). 10-minute soak at 50 users on a production build: 42,398 requests, 0 errors, read p95 19 ms, write p95 50 ms.
- **Recovery drills (`HM-019`, local):** automated backup/restore drill (PASS 12/12, 7 s) and release rollback drill (previous image on the new schema, downgrade/re-upgrade on a copy: PASS). The first restore run found `SEC-35`: a logical restore into a database with pre-set default privileges re-granted UPDATE/DELETE on append-only tables. Runbook updated (restore into a bare database, check grants).
- **Scans and supply chain:** Gitleaks, Semgrep, Trivy (filesystem and both images), pip-audit, npm audit, actionlint. Fixed `SEC-37`:
  - `cryptography` 45 → 50;
  - pytest 9;
  - npm dev advisories;
  - Debian/Alpine updates in the images, with pip removed from the API image and npm removed from the web image.

  Both images now have 0 fixable HIGH/CRITICAL findings. Playwright E2E added to CI.
- **Evidence pack:** `docs/evidence/phase7/` contains the gate index, scans, load, drills, a risk register (R-01 to R-17), an unsigned risk-acceptance form and a privacy-review facts pack. Docs 05, 07, 12 and 13 and the gap register are updated (SEC-30 to SEC-40). The stale ADR-013 "PROPOSED" is annotated in the gap register and the WP14A review.
- **Evidence:**
  - backend 315/315 on `hamz_test` (was 143), ruff/format/mypy clean;
  - Vitest 198/198, tsc/ESLint clean;
  - Playwright 24/24;
  - k6 thresholds pass;
  - both drills PASS;
  - scans as above.

  The CI E2E job is checked with actionlint only (not pushed).
- **Not done (needs owner or third parties):** LBV-09–14 legal review (`HM-018` BLOCKED); external pen test/DAST; AWS restore, rollback and load drills (ODR-007); owner risk acceptance; decisions R-07 (ops/document-manager scope), R-08 (session idle timeout), R-09 (applicant MFA).

## 2026-12-05 (HM-033 follow-up — Agent portrait in the homepage hero)
- **Hero card:** the decorative Australia map (with the jargon label "PKT ↔ AEST / AEDT") is replaced by the agent's card: the owner-supplied portrait (`LBV-02`), name, title, MARN and the Melbourne office address, all owner-confirmed (`LBV-01`–`LBV-04`), so no new public claim. The portrait's black studio background sits in a dark frame that fades to deep green. New `components/public/consultant-hero-card.tsx`; `australia-map-motif.tsx` removed. The longer "Meet your migration agent" section further down is unchanged.
- **Evidence:** tsc and ESLint clean; Vitest 143/143 (1 new: the hero names the agent and shows the photo with alt text, MARN and office); Playwright 21/21; `next build` passes; desktop (1280 px) and phone (390 px) screenshots checked, no sideways scrolling.

## 2026-12-05 (HM-034 — Smarter booking times)
- **One search instead of one per day:** the public booking page used to ask the API for one day at a time, so visitors had to click through days to find free ones. It now fetches the next two weeks once per consultation type (the existing range parameters of `GET /public/booking/slots`) and groups times by calendar day in the chosen clock. Switching clocks needs no new request.
- **Free days up front:** each day card shows its number of free times; days with none are greyed out and disabled, and their accessible names say so. The page opens on the first day with times, and a "Next available: Mon 7 Dec, 10:00 am" button picks the earliest time in one click. If there are no times in two weeks, the page says so and links to the contact page.
- **Both clocks on every time:** each time shows the other office's clock ("4:00 am in Pakistan"), and times that fall at night (00:00–03:59), early morning (04:00–07:59) or late evening (from 21:00) on the other side carry a text warning with an icon, so colour is not the only cue. A new "Only times that suit both Pakistan and Melbourne" filter (08:00–21:00 in both) hides the rest; if it removes the chosen time, the page clears it and says why.
- **Grouping:** times are grouped into Morning, Afternoon and Evening, per consultant.
- **Starting clock (ODR-009 addendum, owner approved 2026-12-05):** a device in Pakistan starts in Pakistan time; Australia and everywhere else start in Melbourne time. The zone is read when step 1 is continued, so server and browser output match. Visitors can still switch.
- **Portal booking form aligned:** the same rules (`lib/utilities/booking-times.ts`), day counts in the Day list, both clocks with warnings, grouping and the same filter. Existing labels kept, so the hand-off from the public page is unchanged.
- **Bugs fixed:** the "Chosen" line said "next day" when Pakistan was still on the previous day (the old helper only knew one direction); the portal form started in Pakistan time for visitors outside Pakistan and Australia.
- **No backend, API or dependency change.** Comfortable-hours limits are named constants, recorded in `docs/08` as adjustable.
- **Evidence:** tsc and ESLint clean; Vitest 142/142 (18 new: the time rules, including both day-shift directions and daylight saving, and the public and portal flows); integration 57/57 on `hamz_test`; Playwright 21/21 twice in a row (the booking spec now uses "Next available" and checks both clocks); `next build` passes. Desktop and phone screenshots checked in Pakistan and Melbourne time.

## 2026-12-05 (HM-033 Phase 5 — Merge to local `main`, validation and final report)
- **Merged into local `main` (not pushed):** fast-forward to the HM-033 phase 4 commit (which includes `feat/portal-booking` and phases 1–4), then `chore/commit-site-images` (consultant photo and reference mockups) and `docs/accept-local-build-tasks` (owner acceptance of the local build stage). The acceptance branch conflicted with this branch's `tasks.md` and `changelog.md` entries; both sides kept (accepted rows HM-022/027/028/029 DONE, new HM-030/HM-031, plus HM-032/HM-033). The consultant photo no longer 404s (known gap from phase 2 closed).
- **Accessibility checks (`e2e/accessibility.spec.ts`):** page language, one `h1`, no skipped heading levels, image alt text, labelled controls, named links and buttons, unique ids, on 14 public pages, 7 portal sections, and 6 staff sections plus a case. Found: the sign-in, register and forgot-password pages had no `h1` (their titles were `h3`). Fixed: `CardTitle` accepts `as="h1"`, and all six auth screens use it; the register success heading is `h1`.
- **Final report:** `docs/17-ui-ux-redesign-report.md` (audit findings and resolutions, design decisions, validation, remaining issues, API dependencies, next steps). `docs/15` §4 links to it; `docs/12` E2E coverage updated.
- **Evidence (merged `main`):** backend 143/143 on `hamz_test`, ruff/format/mypy clean; frontend tsc and ESLint clean; Vitest 124/124; integration 57/57 on `hamz_test`; Playwright 21/21 (the 18 earlier specs passed twice in a row before the 3 new accessibility specs); `next build` passes. A first backend run showed 2 migration-test failures ("must be owner of table") because the run used the app role for migrations; with the documented migration role all 143 pass. No code change was needed.

## 2026-12-05 (HM-033 Phase 4 — Staff workspace)
- **Lists:** cases, enquiries and the document list were capped at 100 rows with no paging and mixed cards and tables. They now use one accessible table (`components/ui/data-table.tsx`: caption, row headers, sortable columns with `aria-sort`, sideways scrolling inside its own region on phones) and Previous / Next paging, 25 rows at a time (`usePagedQuery` asks for 26 rows to know whether a next page exists, because the API returns no totals). Sorting reorders the current page only and says so.
- **Case links:** case references are now links with their own URL (`/admin?section=cases&case=<id>`); opening a case moves focus to its title, "All cases" returns focus to the list.
- **Filters:** cases by what the client sees; appointments by consultant and by range (next 7 / 30 days, before today, all). These API parameters existed but were unused.
- **Error prevention:** accepting a document, changing an enquiry's status, cancelling a task and processing the email queue now ask for confirmation first.
- **Document review:** the review queue shows each uploaded file with its scan status and a Download link (the existing staff download route, which checks access and logs the download).
- **Consistency:** one status-colour map (`lib/utilities/status-tone.ts`) for every staff list and "Staff only" / "Client sees" badges with distinct icons; card titles under each page title are now `h2`. The overview shows "100+" instead of a wrong exact count when a list is full.
- **Found and fixed by the new phone test:** screen-reader text in sortable headers widened the page by 173 px on phones (the scroll region was not a positioned element).
- **Data access unchanged:** no backend or API change; ids in URLs only choose what is shown, and the server still checks access. API gaps are recorded in `docs/15` §4.6.
- **Evidence:** tsc and ESLint clean; Vitest 124/124 (9 new: paging and filter reset, column sort, case link with URL and focus, accept confirmation and queue download, enquiry status confirmation, task cancel confirmation, appointment filters, status-colour map against the backend enums); integration 57/57 on `hamz_test`; Playwright 18/18 (new `e2e/staff-workspace.spec.ts`: case link, sort, reload and Back; phone tables scroll in their own region with no page overflow); `next build` passes.

## 2026-12-05 (HM-033 Phase 3 — Applicant portal and workspace shell)
- **Workspace shell (portal and staff):** sections were held in React state only, so a reload always returned to the overview, Back left the app, and nothing could be bookmarked. Sections now have URLs (`/portal?section=documents`, `/admin?section=cases&case=<id>`); unknown or not-permitted sections fall back to the overview. Navigation items are links. Below `lg` the sidebar, which used to stack above the content, is now a modal drawer opened from a top bar (focus kept inside, Escape closes, focus returns). Skip link; focus moves to each section's `h1` after navigation; section titles are now the page `h1`.
- **Portal overview** rebuilt around four questions: what we need from you (first), where things stand (plain-language status, four-stage progress, "what happens next" as general guidance), next consultation, recent updates. Previously it showed four counters and a raw status code. New `lib/utilities/case-status.ts` explains each `CaseClientStatus`; the cases page uses it too, with updates newest first.
- **Account:** "Sign out of all devices" now asks for confirmation. **Notifications:** "Mark all as read" (one call per item: no bulk endpoint, recorded in `docs/15` §4.6), a link to the related section, accessible names that include the subject.
- **Data access unchanged:** the portal still shows only client-visible fields and events; ids in the URL only choose what to display. No backend or API change.
- **Local environment:** the `hamz-local-postgres` container had stopped (host restart); started again for the test runs.
- **Evidence:** tsc and ESLint clean; Vitest 115/115 (11 new: URL sections and Back, unknown and not-permitted sections, drawer and Escape, skip link, overview questions with staff-only events excluded, mark all read, sign-out confirmation, status map against the backend enum); integration 57/57 on `hamz_test`; Playwright 16/16 (new `e2e/portal-navigation.spec.ts`: URL, reload, Back, heading focus; phone drawer keeps focus off the page behind); `next build` passes.

## 2026-12-04 (HM-033 Phase 2 — Public site redesign)
- **Header:** removed the "Local UI Preview" strip and the Portal/Admin prototype links. Navigation is now Services, Study in Australia, ART & appeals, About, Contact, with "Sign in" and "Book a consultation" (previously no desktop booking button and no sign-in link). The mobile menu closes with Escape and returns focus to its button, closes when a link is chosen, and marks the current page. Skip link to the main content.
- **Footer:** removed "Placeholders", "Pending Verification" and the demo links; contact details are now `tel:`/`mailto:` links; legal links in their own navigation; one "This website is not yet launched" note. Page titles no longer say "(Preview)"; `robots: noindex` is kept (`ODR-009`).
- **Homepage:** plain-language hero (who, what, how to book), trust points, services, common visas, the agent, four steps, assessment prompt and contact. Internal codes and "draft placeholder" wording removed from visitor text; the map illustration is decorative (`aria-hidden`).
- **Seven placeholder pages replaced** (services with `#skilled-migration`, `#employer-sponsored`, `#family`, `#student` anchors; study in Australia; ART and appeals; about; privacy; terms; disclaimer) by factual general copy on a shared `ContentPage` layout. Each shows "Draft — awaiting review"; the legal pages say they are not reviewed and not in force. No fees, success rates, testimonials or guarantees.
- **Booking page:** three steps (consultation → day and time → review and sign in). Removed the hard-coded fallback consultation types and sample times (shown when the API had not answered), the name/email step whose data was never sent, the "MOCK-BOOK" confirmation and internal codes. Times are grouped by consultant as compact buttons with both clocks on the chosen time; nothing is preselected; focus moves to each step's heading. The sign-in hand-off (`buildLoginToBookPath`) is unchanged.
- **Forms:** contact form on the new `Field` primitives (one error summary, focus on the first problem, hints tied to fields); assessment copy, labels and step headings cleaned up. New `components/ui/choice.tsx` (native radio groups).
- **E2E fixture fix (DEF-E2E-02):** the staff Smart Assessment spec failed intermittently with "Invalid multi-factor authentication code". The backend marks the 30 s step in which it *checks* a code as used, which can be the step after the code's own; the fixture remembered the earlier step, in memory only, so a later staff sign-in could reuse a burned step. The fixture now records the later step in a per-run temp file and avoids the last 3 s of a step. Backend unchanged.
- **Known gap:** the consultant photo `/images/team/hamza-asghar.png` is not on this branch (it is on the unpushed `chore/commit-site-images`), so the photo 404s locally until that branch is merged.
- **Evidence:** tsc and ESLint clean; Vitest 104/104 (homepage, header, footer, all seven content pages checked for internal codes; booking with live data only; contact form errors and focus); integration 57/57 on `hamz_test`; Playwright 14/14 three runs in a row (new `e2e/public-navigation.spec.ts`: skip link, phone menu, no sideways scrolling on six pages); `next build` passes.

## 2026-12-04 (HM-033 Phase 1 — Design foundations: forest-green tokens, accessible primitives)
- **Owner decision `ODR-009`:** UI/UX redesign on the forest-green palette, WCAG 2.2 AA; draft copy for placeholder pages; remove visitor-facing jargon but keep `noindex`; design canvas first, then code by phase.
- **Tokens (`frontend/styles/tokens.css`):** navy palette replaced by forest `#173D32`, deep green `#102C25`, ivory, muted gold, sage, slate; added gold-deep (gold-toned text), gold-soft, ink-muted `#5E6B64` (brand slate fails AA on sage and subtle fills), border-strong (3:1 control edges), success/warning/danger/info sets, focus, radius and shadow tokens. `--hm-navy*` renamed to `--hm-primary*`; `--hm-teal` to `--hm-info-fg`.
- **Global styles:** one visible `:focus-visible` ring (2 px forest, gold-soft on dark surfaces); weak gold `focus:ring` and `focus:outline-none` overrides removed from components; `prefers-reduced-motion`; `.hm-skip-link`.
- **Components:** Button adds `danger` and `loading` (`aria-busy`), heights 40/44/48 px; Badge adds status variants and `internal` ("Staff only"); new `components/ui/field.tsx` (`Field` wires label, hint, error, `aria-describedby`, `aria-invalid`) and `components/ui/dialog.tsx` (`ConfirmDialog` on native `<dialog>`); `NoticeBanner` keeps its live regions mounted; status badges now use meaning-based variants (rejected = danger, clean = success, confirmed = success); reject/cancel buttons use `danger`.
- **Clean-up:** 133 raw Tailwind palette classes and all hard-coded hex colours in components (logo, map motif, hero, footer) replaced by tokens.
- **No behaviour or API change.** Spec: `docs/15` §4.
- **Evidence:** tsc and ESLint clean; Vitest 89/89 (21 new: `tests/design-tokens.test.ts` checks every text pair in `tokens.css` against AA, `tests/ui-primitives.test.tsx` covers Field, ConfirmDialog and NoticeBanner; booking tests now pick the alert by content); integration 57/57 on `hamz_test`; Playwright 10/10; `next build` passes.

## 2026-12-04 (HM-032 — Portal booking; booking security fixes; hamz_local clean-up; integration tests on hamz_test only)
- **Portal booking (release scope "booking"):** applicants can now book inside the portal (Appointments → Book a consultation, also from the overview). Before this, no screen called the booking API: the public page's last step only linked to sign-in, and the portal's button linked back to the public page.
  - New `components/portal/portal-booking.tsx`: live types and 21 days of slots, PKT/Melbourne display, meeting mode, day/time, optional own case, notes, idempotency key per form (memory only). A taken or too-soon time is explained and the times reload.
  - Public page step 4 now links to sign-in with `redirect=/portal?book=1&type=…&start=…&consultant=…&mode=…&tz=…` (`lib/utilities/booking-handoff.ts`). The portal validates the parameters, keeps the chosen time if it is still offered (or says it has gone), then clears the URL. `AuthGate` now keeps the query string when redirecting to sign-in. The public page also no longer keeps its placeholder type id (`initial-30`) once live types load.
- **Security fixes (backend):** `SEC-28` — booking linked other applicants' cases/enquiries; `SEC-29` — idempotency keys were looked up across all users, so a reused key returned another applicant's appointment and meeting link. Both now refused; details in the gap register.
- **Defect `DEF-BOOK-03`:** slot search listed consultants regardless of account status, while booking refuses inactive consultants, so a disabled consultant's times were shown but could never be booked. Slot search now uses active consultants only.
- **E2E seed:** the E2E consultant gets opening hours (every day, 07:00–22:00 Melbourne); earlier runs' E2E consultants stop offering times.
- **Integration tests use only `hamz_test`:** `npm run test:integration` now runs `scripts/run-integration.mjs` (own backend on :8002 against `hamz_test`; seed scripts inherit the test database URL). `vitest.config.ts` refuses integration runs without a `*_test` database and `INTERNAL_API_BASE_URL`. Root cause of the `hamz_local` clutter: the suites seeded through the backend's default database (`hamz_local`) and called the developer backend on :8000. Docs: `docs/12` §4b.
- **`hamz_local` clean-up (local demo database, synthetic data):** backup taken first (`pg_dump -Fc`, outside the repo, verified with `pg_restore -l`). Then, in one transaction: 159 opening-hour rules and 2 blackouts of 61 leftover test consultants deleted; those 61 accounts set to `DISABLED` (kept, not deleted: appointments and append-only audit logs reference them); 8 duplicate "General Visa Review" (`TYPE_*`) types deactivated and made non-bookable. The demo consultant and the demo applicant's records are unchanged. The public booking page now lists only `INITIAL_30` and `STRATEGY_60` and only the demo consultant's times. Left as records: 9 future test appointments between test applicants and test consultants.
- **Evidence:** backend 143/143 on `hamz_test` (4 new tests; each fails on the old code), ruff/format/mypy clean; frontend tsc/ESLint clean, Vitest 68/68 (10 new), integration 57/57 on `hamz_test` (`hamz_local` user count unchanged at 365 across integration and E2E runs), Playwright 10/10 (2 new booking specs).

## 2026-12-04 (Owner acceptance of the local build stage)
- Re-verified current `main` before acceptance:

  | Check | Result |
  |---|---|
  | Backend tests (`hamz_test`) | 139/139 |
  | ruff, ruff format, mypy | clean |
  | Frontend tsc, ESLint | clean |
  | Vitest | 58/58 |
  | BFF integration tests (live backend) | 57/57 |
  | Playwright | 8/8 |
  | GitHub CI on `main` | green |

  Each task's deliverables were spot-checked as present.
- **Owner accepted** `HM-022` (WP14B), `HM-027` (WP15), `HM-028` (WP16) and `HM-029` (WP-AWS-01L) → **DONE**. `HM-022` was accepted without the separate independent audit (WP14C) its record called for (owner waiver).
- Follow-ups recorded as new tasks: `HM-030` (applicant MFA enrolment UI, P1) and `HM-031` (public rate limiting/bot protection, `SEC-08`, P0 before launch).
- `progress.md`: "Current state" rewritten. The old text still said Phase 1 was blocked, nothing was committed, and staging was planned. It now has a per-phase status table and new next actions.

## 2026-12-04 (Local environment: migration 0012, backend rebuild, storage volume)
- `hamz_local` backed up (`pg_dump -Fc`, outside the repo) and migrated `0011` → `0012` with the migration role. `hamz-local-backend` rebuilt on the hardened Dockerfile (non-root UID 10001); health OK.
- **Defect found (DEF-LOCAL-01):** the local `docker-compose.yml` mounted no volume for `/app/storage`. Uploaded documents and email previews lived in the container's writable layer and were lost whenever the container was recreated. As a result, 30 `documents` rows in `hamz_local` (all synthetic; 18 created on 2026-12-04) now point at missing files, and downloading them fails. The rows are left in place: audit and access logs are append-only and versions are `RESTRICT`.
- **Fix:** named volume `hamz_backend_storage` mounted at `/app/storage`. A file written there was still present after a forced container recreation.
- Demo seed re-run (`seed_local_demo.py`). Demo users got fresh credentials, and the existing `[DEMO]` case `HM-2026-0021` and its records were kept.

## 2026-12-04 (ODR-008 — Lean AWS under US$60/month: adapters, containers, Terraform; local, $0, nothing created in AWS)
- **Decision recorded:** `ODR-008` in `decisions.md`. Supabase rejected; AWS kept in a lean shape:
  - one EC2 `t4g.small` running Docker Compose, single-AZ RDS `db.t4g.micro`, no NAT/ALB/Fargate;
  - GuardDuty Malware Protection for S3;
  - no AWS staging;
  - CloudFront flat-rate Free plan + Caddy.

  ADR-010 amended (Caddy is the single proxy); the ADR-017 cost baseline is superseded. **No provisioning authorised** (ODR-007 still needs approval).
- **Cost:** ≈ US$48–55/month (≈ 63–70 if CloudFront Pro is needed). EC2, EBS, RDS, IPv4, S3 and KMS prices were checked against the AWS Price List API (read-only). Detail in `AWS_PRODUCTION_TRANSITION_PLAN.md` Parts L1–L4; the WP14A design is kept as the growth path.
- **Backend adapters:**
  - `app/storage/s3.py` `S3StorageProvider`: SSE-KMS on every write and copy, strict `quarantine|clean|rejected/<hex>` keys, tag reads.
  - `app/storage/factory.py`: `STORAGE_BACKEND=local|s3`, with path-style addressing for local emulators.
  - `app/scanner/guardduty.py`: `GuardDutyS3Scanner` keeps the local signature/MIME checks and otherwise returns `PENDING`; `GuardDutyVerdictReader` maps the tag and treats unknown values as `FAILED`.
  - `DocumentService`: pending upload and pending new-version paths; `resolve_pending_scan`, which is idempotent and row-locked and moves the object back if a commit fails; `sweep_pending_scans` with a timeout to `SCAN_ERROR` and per-object error isolation.
  - Worker `process_pending_scans` runs only in `guardduty_s3` mode.
- **Migration `0012_document_version_file_meta`:** nullable `original_filename` and `content_type` on `document_versions`. A promoted version carries its own name and type, and historical downloads use their own type.
- **SES:** `AmazonSESEmailProvider` now uses the SES v2 `SendEmail` API with a configuration set and a template tag.
  - Errors return retryable results that carry only AWS error codes, never recipient or content.
  - It fails closed (`AWS_SES_NOT_AUTHORIZED`) outside staging/production unless a client is injected.
- **Settings:** staging/production now require `STORAGE_BACKEND=s3` with a bucket, `S3_KMS_KEY_ID`, no custom S3 endpoint, `SCANNER_MODE=guardduty_s3` and `AWS_REGION=ap-southeast-2`.
- **Containers:**
  - `backend/Dockerfile`: multi-stage, venv copy, non-root UID 10001, root-owned code, healthcheck, `--proxy-headers` trusted only via `FORWARDED_ALLOW_IPS`.
  - `frontend/Dockerfile`: Next.js `output: "standalone"`, non-root, `NEXT_PUBLIC_SITE_URL` build argument.
  - `deploy/docker-compose.prod.yml`: read-only, cap-drop ALL, `no-new-privileges`, awslogs, memory limits for 2 GB.
  - `deploy/caddy/`: DNS-01 via Route 53; trusts `X-Forwarded-For` only from CloudFront and rewrites it to the verified client IP; `X-Origin-Verify` lock.
  - `deploy/fetch-params.sh`: Parameter Store → per-service env files, mode 600.
  - `deploy/migrate.sh` and `deploy/deploy.sh`.
  - `deploy/docker-compose.rehearsal.yml` and `rehearsal-verify.sh`: local production rehearsal using the moto S3 emulator. MinIO images are no longer on Docker Hub.
- **Terraform** `infra/terraform/`: network, compute, database, storage + GuardDuty plan, edge, email, ops, GitHub OIDC deploy role. `fmt` and `validate` pass offline (Terraform 1.17.3, AWS provider 6.75.0); no NAT, ALB, ECS or Multi-AZ resources. **Not planned, not applied.**
- **CI/CD:**
  - `.github/workflows/deploy.yml`: manual, inert unless `HAMZ_DEPLOY_ENABLED`, `production` environment, OIDC, arm64 build, SSM Run Command with no Git credentials on the host.
  - `ci.yml`: new offline Terraform job.
- **Docs:**
  - `docs/02` §7b, `docs/03` §0, `docs/09` §2b, `docs/10` §3a, `docs/11` §0, `docs/13` §0, `docs/14` §0.
  - Gap register: SEC-08 (CloudFront WAF + client-IP integrity), SEC-13, SEC-14 (GuardDuty chosen, implemented locally), SEC-15.
  - `tasks.md` `HM-029`.
- **Tests:** new `backend/tests/test_aws_lean_adapters.py` (28 tests): moto S3 contract and key guard, GuardDuty tag mapping, scanner, settings validators, lifecycle on `hamz_test` (clean promotion, infected, timeout, pending new version, error isolation), SES Stubber.
- **Verification evidence (2026-12-04):**

  | Check | Result |
  |---|---|
  | Backend tests (`hamz_test` at `0012`) | **139/139** |
  | ruff, ruff format, mypy | clean |
  | Frontend tsc, ESLint | clean |
  | Vitest | **115/115** |
  | Playwright (includes `next build` with standalone output) | **8/8** |
  | Terraform `fmt -check`, `validate` | pass |
  | Production images (`backend/Dockerfile`, `frontend/Dockerfile`) | build |
  | Local rehearsal (`deploy/rehearsal-verify.sh`) | **pass**: HTTPS 200 with HSTS via Caddy; `/login`, `/contact` and `/smart-assessment` 200; API unpublished; api/worker/web read-only as UID 10001; upload → `quarantine/` (SCANNING) → simulated GuardDuty tag → worker container promoted it to `clean/` (CLEAN/AVAILABLE) |

  The rehearsal found and fixed two rehearsal-only issues: local email previews need a writable `/app/storage` (tmpfs), and bucket init was not idempotent. The stack was then removed (`down -v`). The `hamz-caddy` production image (xcaddy plugins) has **not** been built yet; build and pin plugin versions at WP-AWS-04L.
- **Repository defect found and fixed (DEF-ODR8-01):** the root `.gitignore` rule `storage/` also matched the code package `backend/app/storage/`, so `base.py` and `local.py` (WP11) had never been committed. A fresh clone, including GitHub CI, could not import the app. The rule is now anchored (`/storage/`, `/backend/storage/`). Data directories and caches are still ignored, and the package shows as untracked, ready for the next commit. Not changed, but noted: the global `*.png` rule also excludes `frontend/public/images/team/hamza-asghar.png`. A GitHub-built web image would lack the portrait, so the owner should decide whether to commit it.
- **CI fix (frontend job, failing on `main` before this work):** five Vitest BFF integration suites need `backend/.venv` and a live backend on `:8000`, which the frontend CI job does not have (`.venv/bin/python: not found`). They are now opt-in (`HAMZ_BFF_INTEGRATION=1`, `npm run test:integration`). `npm test` runs the 58 self-contained tests and the integration command runs the other 57, so the total is still 115 and both modes pass locally. Documented in `docs/12` §4b.
- **Not done / owner decisions:**
  - AWS account Paid plan; budget value; domain and DNS move to Route 53; SES production access; CloudFront flat-rate plan eligibility and WAF rate rules;
  - LBV-08–14 before real data;
  - approval to provision (WP-AWS-02L onward).

  `hamz_local` was not migrated to `0012` (only `hamz_test` was), and the `hamz-local-backend` container was not rebuilt with the new Dockerfile. No commits made.

## 2026-12-04 (WP16 — Public forms, client-staff messaging, browser E2E tests; local, synthetic data)
- **Public contact form** (`/contact`) now submits to `POST /api/v1/public/enquiries` through a new origin-checked BFF route; shows a short reference (`ENQ-xxxxxxxx`), and plain-language messages for duplicates (409), validation (400/422) and origin failures (403). "Preview / no data sent" copy removed.
- **Smart Assessment** (`/smart-assessment`) now submits to the new `POST /api/v1/public/assessments`: creates a `SMART_ASSESSMENT` enquiry, an `assessments` row (closed `v1` answer schema; only the chosen pathway's answers are sent) and a consent record. Consent and the "not an automated eligibility outcome" acknowledgement are required server-side. Staff see the answers in the enquiry queue (`GET /admin/enquiries/{id}/assessment`).
- **Client-staff messaging** on the existing `messages` table: applicant endpoints (`/applicant/cases/{id}/messages`, `/read`, `/applicant/messages/unread-count`) and staff endpoints (`/admin/messages/threads`, `/admin/cases/{id}/messages`, `/read`) with ownership and consultant-assignment scope, CSRF, `MESSAGE_SENT` audit (no body) and a data-minimised `NEW_MESSAGE` email (no message text). Migration `0011_message_thread_indexes` adds thread indexes and a 1–4000 character body check.
- **UI:** portal "Messages" tab (unread badge, overview prompt) and staff "Messages" inbox plus a "Client messages" panel on each case, styled and labelled separately from the staff-only internal notes panel. Shared `MessageThread` component renders text only and keeps data in React state.
- **BFF hardening:** new `[id]` routes validate UUIDs before building backend URLs (`invalidIdResponse`); BFF Origin check accepts a server-only runtime `BFF_ALLOWED_ORIGINS` list.
- **DEF-WP16-01 (found by E2E, fixed):** `GET /auth/me` returns a flat object, but the auth context expected `{user, session}`, so in a real browser no one was treated as signed in and every permission check failed. Unit tests mocked `useAuth` and missed it. Fixed in `bffClient.getMe()` (`normalizeMe`) with a contract test (`tests/bff-auth-me.test.ts`).
- **Browser E2E (Playwright 1.65, Chromium):** `frontend/playwright.config.ts`, `frontend/e2e/` (README, global setup, TOTP helper, 3 spec files, 8 tests): public forms, duplicate handling, cross-site POST refusal, assessment queue, applicant→consultant (TOTP MFA)→applicant messaging, internal-note isolation, staff-route refusal. Isolated stack: `hamz_test` only (enforced), API on `:8001`, Next.js production build on `:3101`; `backend/scripts/seed_e2e.py` seeds fresh synthetic users per run (refuses non-`*_test` databases). `npm run test:e2e`.
- **Tests:** new `backend/tests/test_wp16_messaging_assessment.py` (18 tests incl. IDOR, scope, CSRF, note separation, email minimisation); WP15 staff-route list extended; frontend form tests now assert the submitted payloads; new portal/staff messaging tests.
- **Verification evidence (2026-12-04):** backend **111/111** on `hamz_test`, ruff and mypy clean; frontend tsc and ESLint clean, Vitest **115/115**, `next build` passes; Playwright **8/8** on two consecutive runs.
- **Local environment:** `hamz_local` backed up (`pg_dump -Fc`, outside the repo), `hamz-local-backend` rebuilt and recreated, `alembic upgrade head` → `0011`. Health OK; new routes respond (401/422 unauthenticated).
- **Environment note:** Chromium needed `libasound.so.2`, missing on this WSL host without sudo; the Ubuntu package was downloaded (not installed) into `~/.cache/hamz-e2e-libs` and passed via `E2E_BROWSER_LIB_DIR`. Documented in `frontend/e2e/README.md`.
- **Not changed / remaining:** rate limiting and bot protection on public endpoints (`SEC-08`) before any public launch; applicant MFA enrolment UI; no commits made.

## 2026-12-04 (Local synthetic demo data)
- Added `backend/scripts/seed_local_demo.py`: repeatable, local-only seed (refuses any environment other than `local` and any database other than `hamz_local` / `*_test`). Creates fictional `example.com` users (super_admin and consultant with TOTP MFA, one applicant), consultant availability Mon–Wed 10:00–16:00 Melbourne, three enquiries, one `[DEMO]` Subclass 189 case with client-visible and staff-only history, a pinned internal note, two tasks, two document requests, and a confirmed in-person consultation. Passwords and MFA secrets are generated per run, printed once, and stored only as hashes / encrypted secrets; nothing secret is committed.
- Seeded `hamz_local` via the backend container (case `HM-2026-0021`). Verified against the running API: applicant login sees only their own case, appointment and 2 requests and gets 403 on staff routes; consultant login passes TOTP MFA and sees the assigned case and appointment. A dry run also left the same demo records in the disposable `hamz_test` database.

## 2026-12-04 (WP15 — Production applicant portal and staff workspace, local, synthetic data)
- Replaced the portal and admin prototypes (`applicant-portal-prototype.tsx`, `admin-command-center-prototype.tsx` and their mock data) with live, backend-driven workspaces under `frontend/components/portal/`, `frontend/components/admin/` and shared `frontend/components/workspace/`. No demo/mock mode remains on `/portal` or `/admin`.
- **Applicant portal (`/portal`):** overview (cases, outstanding document requests, next consultation, unread notifications); cases with client-visible updates; documents (upload against a request or freely, rejection reasons shown, downloads); appointments (cancel with reason, reschedule from live slots, 24-hour self-service cut-off mirrored from the backend); notifications; account (own profile, password change, sign out of all devices).
- **Staff workspace (`/admin`):** overview KPIs; enquiries (filter/search, status, convert to case with consultant assignment); cases (filter/search; detail with status update and explicit "show to client" choice, consultant assignment, staff-only internal notes, tasks, document requests and review, files); documents review queue; appointments (completed / no-show / cancel with audited reason, Google Calendar sync status); audit & operations (audit events, email/reminder queue). Navigation is permission-aware; `AuthGate` redirects signed-out users and refuses the wrong audience (UX only; FastAPI is authoritative).
- **Backend additions:** `GET /api/v1/applicant/profile` (own profile from session), `GET /api/v1/admin/staff` (minimal staff directory), `POST /api/v1/admin/documents/requests/{id}/review` (accept/reject, reason required to reject, audited). BFF routes added for these plus the previously missing `POST /api/applicant/documents/[id]/versions`.
- **Security defects found and fixed (see `PRODUCTION_SECURITY_GAP_REGISTER.md`):**
  - **SEC-24 (Critical):** applicant sessions could read `/admin/appointments`, `/admin/documents`, `/admin/cases`, `/admin/appointments/sync-status` and `/consultant/appointments`, and call appointment override/sync. Fixed with a router-level staff-role gate on all `/admin/*` and `/consultant/*` routers.
  - **SEC-25 (High):** client-visible case events could expose internal status names and staff user IDs. Fixed (`CaseClientEventResponse`; client events store client statuses only).
  - **SEC-26 (High):** consultant assignment not enforced on document requests and staff appointment views/overrides. Fixed.
  - **SEC-27 (Low):** `GET /admin/documents/requests` was shadowed by `/{document_id}` (always 422). Fixed.
- **Doc/code drift corrected:** `docs/05` listed a `PATCH /admin/documents/requests/{id}` review route that never existed; replaced with the implemented `POST …/review`.
- **Tests:** new `backend/tests/test_wp15_portal_admin_api.py` (7 tests) and `frontend/tests/workspace-portal-admin.test.tsx` (12 tests). `test_wp13_notifications` test principal aligned with the real `operations_staff` permissions (`applicant:read`). Prototype UI tests removed from `milestone2-flows.test.tsx`.
- **Verification evidence (2026-12-04):** backend **93/93** on `hamz_test`, ruff and mypy clean; frontend tsc and ESLint clean, Vitest **109/109**, `next build` passes. Smoke test through Next.js (`next start` on :3001) against the new backend (uvicorn on :8001, `hamz_test`): applicant 200 on own routes and 403 on staff routes; consultant sees only assigned case; request → multipart upload → review works; review without CSRF or from a foreign origin returns 403.
- **Local environment (owner-requested, 2026-12-04):** `hamz_local` backed up (`pg_dump -Fc`, kept outside the repo), `hamz-local-backend` image rebuilt and container recreated with WP15 code, and `alembic upgrade head` applied `0010_scrub_job_payload_secrets` to `hamz_local` (172 jobs retained). New routes verified live on :8000.
- **Not changed / remaining:** secure applicant↔staff messaging, applicant MFA enrolment UI and browser E2E tests are not built. Synthetic data only (`ODR-006`).

## 2026-12-04 (ODR-006 — Phase 1 Exit Gate owner sign-off with deferred legal items)
- Recorded `ODR-006` in `decisions.md`: business identity confirmed (`LBV-01`–`LBV-06`), `ADR-001/002/009/010/011/013/017` approved (Nginx dropped), `LBV-08`–`LBV-14` and `ADR-012` deferred as placeholders, Phase 1 Exit Gate signed off with conditions. The former WP14A governance proposal is renumbered `ODR-007` (still PROPOSED).
- Site content: `BUSINESS_PLACEHOLDER` replaced with owner-confirmed details and the consultant portrait (`frontend/public/images/team/hamza-asghar.png`, rendered with `next/image`); backend `app/core/business.py` supplies the office address to emails and appointments.
- Owner's legal drafts saved verbatim in `PHASE_1_LEGAL_COMPLIANCE_DRAFTS.md` with a DRAFT/NOT APPROVED banner; a personal email address in the draft was replaced with a business-account placeholder.
- Updated `LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md`, `tasks.md` (`HM-002`, `HM-003`, `HM-005`), `progress.md` and `README.md`; removed the superseded `README copy.md`.
- Updated the stale `milestone2-flows.test.tsx` assertion that required the MARN to be hidden (it is now owner-confirmed).
- **Verification (2026-12-04, after content changes):** backend 86/86 on `hamz_test` (`hamz_migration` role for migrations); ruff and mypy clean. Frontend: tsc and ESLint clean; Vitest 99/99 (one intermediate run in a shell with the backend venv active showed 11 failures; it did not reproduce in three later runs); `next build` passes.

## 2026-12-04 (WP14B — Pre-Cloud Security Remediation, local, $0)
- Executed **WP14B** on owner instruction, remediating the WP14A findings that gate any cloud deployment. **Uncommitted**, layered on the still-uncommitted WP13C working tree. No AWS access, no spend, no Git commits.
- **SEC-01 / DEF-WP14A-04 (High), Auth tokens in job payloads:** `NotificationService.seal_template_context()` encrypts `verification_url`, `reset_url` and `join_url` into `payload_json.sealed_context` (local Fernet via `SecretEncryptor`; KMS required before cloud). Removed the duplicate `context`/`recipient` payload keys. The worker decrypts in memory at send time and `scrub_job_payload()` removes sealed and legacy secrets on `SENT`/`DEAD_LETTER`. New Alembic data migration `0010_scrub_job_payload_secrets` (irreversible). Removed recipient email from the reminder-processed log line.
- **SEC-02 / DEF-WP14A-01 (High), Auth link URLs:** new `PUBLIC_BASE_URL` setting (validated origin; `https://` required in staging/production) and `app/core/urls.build_public_url()` with route keys. Verification and reset links now target `/verify-email` and `/reset-password` (previously `localhost:3000/auth/verify` and `/auth/reset-password`, which did not exist). Portal links now target `/portal` (previously the non-existent `/portal/appointments` and `/portal/documents`). `validate_email_url()` rejects HTTP in deployed environments. All `localhost:3000` literals removed from backend application code.
- **SEC-03 / DEF-WP14A-03 (High), Open redirect:** `frontend/lib/utilities/safe-redirect.ts` (`getSafeRedirectPath`, allow-list `/portal`, `/admin`, `/book-consultation`) used by `login-form.tsx` for both the password and MFA paths.
- **DEF-WP14A-02 (Medium):** booking flow link `/auth/login?redirect=/portal/appointments` changed to `/login?redirect=/portal`.
- **SEC-06 / DEF-WP14A-05 (Medium):** `frontend/proxy.ts` (Next.js 16 Proxy) optimistically gates `/portal/*` and `/admin/*` on the `hamz_session` cookie; FastAPI remains authoritative.
- **SEC-20 / DEF-WP14A-08 (Low):** API docs (`/api/docs`, `/api/redoc`, `/api/openapi.json`) disabled by default outside local/test; settings validation rejects enabling them, and rejects non-`ses` email providers, in staging/production.
- **SEC-22 / DEF-WP14A-09 (Low):** added `backend/.dockerignore` and `frontend/.dockerignore`.
- **DEF-WP14A-07 (Medium), Isolated test DB:** `tests/conftest.py` guard (only `*_test` databases), `backend/scripts/create_local_test_db.sh`, WP12/WP13 suites no longer fall back to `hamz_local`, CI Postgres service renamed to `hamz_test`. **Finding:** before this change, the WP12/WP13 suites wrote synthetic test data into the developer database `hamz_local` by default.
- **Verification evidence (2026-12-04):**
  - Backend against the disposable `hamz_test` database (`alembic upgrade head` 0001→0010 clean): **86/86 pytest passed, 0 skipped** (72 pre-existing + 14 new in `tests/test_wp14b_security_remediation.py`).
  - Guard check: importing `conftest.py` with `DATABASE_URL=…/hamz_local` aborts (`pytest.exit`); `hamz_test` accepted.
  - `ruff check` clean; `ruff format --check` clean (118 files); `mypy app` 0 issues (95 files).
  - Frontend: `tsc --noEmit` clean; ESLint clean; Vitest **99/99** (10 files; +32 new tests in `safe-redirect.test.ts` and `proxy-route-guard.test.ts`); `next build` passed (58 routes, Proxy registered). `frontend/next-env.d.ts` was backed up before the build and restored byte-for-byte afterwards.
- **Not changed / remaining:** `hamz_local` dev database not migrated to `0010` (owner/developer action); KMS envelope encryption (WP-AWS-01); application rate limiting, CSP/HSTS, admin sweep endpoint restriction and job-payload retention purge remain open (see `PRODUCTION_SECURITY_GAP_REGISTER.md`). Phase 1 Exit Gate remains **BLOCKED**.

## 2026-11-29 (WP13C — Targeted Notification Security & Reminder Reliability Remediation)
- Completed targeted remediation of all findings from the **WP13B Independent Acceptance Audit**:
  - **DEF-WP13-03 (Strict Email Template URL Scheme Validation):**
    - Implemented `validate_email_url(url, field_name)` in `backend/app/communications/templates.py` using standard library `urllib.parse.urlsplit`.
    - Strictly restricts template URLs to absolute `http://` and `https://` schemes with non-empty network locations (`netloc`).
    - Rejects dangerous URI schemes (`javascript:`, `data:`, `file:`, `vbscript:`, `intent:`), missing schemes/hosts, and ASCII control characters/newlines with `AppError(code="INVALID_URL_SCHEME", status_code=400)`.
    - Integrated validation across all 7 email template generators (`APPOINTMENT_CONFIRMATION`, `APPOINTMENT_RESCHEDULED`, `APPOINTMENT_CANCELLED`, `APPOINTMENT_REMINDER_24H`, `AUTH_VERIFICATION`, `AUTH_PASSWORD_RESET`, `DOCUMENT_REQUESTED`) before HTML escaping.
    - Exported `validate_email_url` in `backend/app/communications/__init__.py`.
  - **DEF-WP13-04 (Reminder Annulment on Reschedule to $\le 24$h):**
    - Updated `NotificationService.schedule_appointment_24h_reminder()` in `backend/app/services/notification_service.py` to actively query and cancel any existing queued reminder (`self.cancel_appointment_reminders(appointment_id)`) when `reminder_time <= current_time` (e.g. rescheduling to $\le 24$ hours from now) before returning `None`.
  - **DEF-WP13-01 & DEF-WP13-02 (At-Least-Once Delivery & Stale Job Recovery Documentation):**
    - Updated `docs/02-system-architecture.md` (§12.3) and `docs/08-appointment-workflow.md` (§13) with explicit at-least-once delivery semantics, detailing why PostgreSQL `SKIP LOCKED` prevents simultaneous concurrent claims but cannot guarantee exactly-once delivery over unreliable external email networks.
    - Documented known limitation and recovery boundary for stale `SENDING` jobs: currently safe within the single transaction rollback boundary, but requiring an automated stale `SENDING` sweeper (`status == SENDING AND updated_at < now - heartbeat_timeout`) if status transitions are committed in independent transactions in future phases.
- **Verification Evidence:**
  - Added comprehensive automated regression tests in `backend/tests/test_wp13_notifications.py`:
    - `test_email_template_url_scheme_validation()`: verifies rejection of malicious URL schemes, malformed URLs, control characters, and allows valid HTTP/HTTPS URLs with query string escaping.
    - `test_appointment_reminder_rescheduling_and_cancellation_lifecycle()`: verifies reminder cancellation on reschedule to $\le 24$h, rescheduling to $>24$h without duplicate records, initial booking $\le 24$h, and appointment cancellation.
  - Backend pytest suite: **72/72 tests passing** against PostgreSQL 16 (17/17 in `test_wp13_notifications.py`).
  - Backend quality gates: `ruff check` (clean), `ruff format` (clean, 92 files), `mypy` (94 source files in `app/`, 0 errors).
  - Frontend quality gates: ESLint (clean), TypeScript `tsc --noEmit` (clean), Vitest (**67/67 tests passing** across 8 test suites), Next.js production build (`next build`) passing (58 static/prerendered routes).
- **Governance & Non-Negotiables:**
  - Preserved Phase 1 Exit Gate `BLOCKED`, AWS provisioning `NOT AUTHORIZED` ($0.00 spend), synthetic test data only, zero Git commits or pushes.

## 2026-11-29 (WP13 — Communications, Queued Notifications & Background Jobs Engine)
- Completed implementation of **WP13 (HM-017)**: Durable, local-first transactional notification outbox and background job engine.
- **Alembic Database Migration (`0009_delivery_status_cancelled`):**
  - Added `'CANCELLED'` status value to PostgreSQL `delivery_status_enum` to support clean annulment of scheduled 24-hour appointment reminders when an appointment is cancelled.
  - Executed cleanly via `MIGRATION_DATABASE_URL` as database owner `hamz_migration`.
- **Communications Package & Pluggable Email Providers (`backend/app/communications/`):**
  - Defined `EmailMessage`, `EmailDeliveryResult`, and abstract `EmailProvider` protocol in `base.py`.
  - Implemented `LocalFilesystemEmailProvider` in `local_email.py`: writes RFC 822 / HTML preview files to `backend/storage/emails/` with strict POSIX `0700` directory and `0600` file permissions; maintains zero cloud spend ($0.00 AWS).
  - Implemented `AmazonSESEmailProvider` stub in `ses_email.py`: fails closed locally with HTTP 501 `AWS_SES_NOT_AUTHORIZED` until Phase 1 Exit Gate is passed.
  - Implemented `EmailTemplateEngine` in `templates.py`: supports all 7 required notification templates (`APPOINTMENT_CONFIRMATION`, `APPOINTMENT_REMINDER_24H`, `APPOINTMENT_RESCHEDULED`, `APPOINTMENT_CANCELLED`, `DOCUMENT_REQUESTED`, `AUTH_VERIFICATION`, `AUTH_PASSWORD_RESET`).
  - Integrated anti-XSS HTML escaping on all user-supplied template parameters and dual-timezone formatting for Melbourne (`Australia/Melbourne`, AEDT/AEST) and Pakistan (`Asia/Karachi`, PKT).
  - Implemented `EmailProviderFactory` in `factory.py`.
- **Transactional Outbox Repositories & Services (`backend/app/repositories/`, `backend/app/services/`):**
  - Implemented `NotificationRepository`: handles `create_notification()`, `create_background_job()`, `claim_queued_jobs()` (with `SELECT ... FOR UPDATE SKIP LOCKED`), `claim_queued_reminders()` (with `SKIP LOCKED`), `list_for_applicant()`, `get_queue_stats()`, and reminder cancellation.
  - Implemented `NotificationService`: provides `enqueue_email_notification()`, `schedule_appointment_24h_reminder()`, `cancel_appointment_reminders()`, `list_applicant_notifications()`, `mark_as_read()`, and `get_queue_stats()`.
- **Business Event Transactional Outbox Wiring:**
  - `AppointmentService.book_appointment()`: Atomically commits booking + `APPOINTMENT_CONFIRMATION` notification + immediate job + 24-hour reminder (`24_HOUR_EMAIL`) scheduled at `starts_at - 24 hours`.
  - `AppointmentService.reschedule_appointment()`: Atomically commits reschedule + `APPOINTMENT_RESCHEDULED` notification + updates the pending 24-hour reminder schedule in `background_jobs`.
  - `AppointmentService.cancel_appointment()`: Atomically commits cancellation + `APPOINTMENT_CANCELLED` notification + marks pending 24-hour reminder jobs as `CANCELLED`.
  - `DocumentService.create_document_request()`: Atomically commits document request + `DOCUMENT_REQUESTED` notification.
  - `AuthTokenService`: Atomically commits verification and password reset tokens + outbox notifications (`AUTH_VERIFICATION`, `AUTH_PASSWORD_RESET`).
- **Background Worker Engine (`backend/app/jobs/worker.py`):**
  - Implemented `BackgroundJobRunner`: processes batches of pending jobs and appointment reminders.
  - Enforces concurrency safety across multiple workers using PostgreSQL `SELECT ... FOR UPDATE SKIP LOCKED`.
  - Implemented exponential backoff retry policy ($30 \times 2^{\text{attempts}}$ seconds) up to a maximum of 3 attempts.
  - Implemented dead-letter queue isolation: transitions failed jobs to `DEAD_LETTER` with `last_error` recorded, updating the corresponding `Notification` to `FAILED`.
  - Implemented CLI runner `run_worker_loop()` supporting both `--once` single-sweep and continuous polling modes.
- **REST API Endpoints (`backend/app/api/v1/`):**
  - `GET /api/v1/applicant/notifications`: Lists applicant's notifications (ownership enforced; IDOR protected).
  - `PATCH /api/v1/applicant/notifications/{id}/read`: Marks notification as read (ownership verified; CSRF enforced).
  - `GET /api/v1/admin/jobs/status`: Returns queue backlog, sent, and dead-letter counts.
  - `POST /api/v1/admin/jobs/sweep`: Triggers an on-demand worker sweep (requires `task:manage` permission and CSRF).
  - Mounted routers in `backend/app/api/v1/router.py`. Rebuilt and restarted `hamz-local-backend` container.
- **Next.js BFF Integration & UI Components (`frontend/`):**
  - Created BFF Route Handlers:
    - `/api/applicant/notifications`
    - `/api/applicant/notifications/[id]/read`
    - `/api/admin/jobs/status`
    - `/api/admin/jobs/sweep`
  - Extended typed SDK client `bffClient` (`frontend/lib/bff-client.ts`) with `listApplicantNotifications()`, `markNotificationRead()`, `getBackgroundJobsStatus()`, and `sweepBackgroundJobs()`.
  - Integrated notifications into `ApplicantPortalPrototype` with unread badge counter and "Mark as Read" action.
  - Integrated queue metrics cards and "Trigger Worker Sweep" button into `AdminCommandCenterPrototype`.
- **Verification Evidence:**
  - Backend: 70/70 pytest tests passing against PostgreSQL 16 (15 tests in `backend/tests/test_wp13_notifications.py`).
  - Frontend: 67/67 Vitest tests passing across 8 test suites (including 5 new tests in `frontend/tests/bff-notifications.test.ts`).
  - Code Quality: `ruff check` (clean), `ruff format` (91 files clean), `mypy` (94 source files in `app`, 0 errors), Next.js `typecheck` (clean), ESLint (0 errors, 0 warnings), Next.js production build passing (58 static/prerendered routes).
  - Zero commits or pushes; Phase 1 Exit Gate remains `BLOCKED`; $0 AWS spend.

## 2026-11-29 (WP12B — Scheduling Security & Integration Remediation)
- Resolved all 6 findings from the independent WP12A acceptance audit (`DEF-WP12-01` through `DEF-WP12-06`).
- **DEF-WP12-01 & DEF-WP12-02 (Consultant Authorization & Meeting URL Decryption Gating):**
  - Refactored `get_appointment()`, `cancel_appointment()`, and `reschedule_appointment()` in `backend/app/services/appointment_service.py`.
  - Scoped consultant capabilities strictly to assigned appointments (`appt.consultant_user_id == principal.user.id`). Unassigned consultants attempting to inspect, cancel, or reschedule an appointment receive HTTP 403 `FORBIDDEN`.
  - Decrypting meeting URL ciphertext (`join_url_ciphertext`) occurs strictly inside `_to_appointment_response()` **after** authorization checks pass, completely eliminating unauthorized exposure of Google Meet credentials.
  - Global override privileges are preserved strictly for `super_admin` and `operations_staff`.
- **DEF-WP12-03 (Live Public Consultation Booking BFF Integration):**
  - Replaced prototype mock slot dictionary in `frontend/components/public/consultation-booking-flow.tsx` with live data fetching from Next.js Route Handlers `/api/public/booking/consultation-types` and `/api/public/booking/slots`.
  - Added dynamic 14-day date picker, dual-timezone display (`Australia/Melbourne` / `Asia/Karachi`), loading skeleton states, error banners with retry buttons, and empty slot availability notices.
  - Preserved ADR-016 compliance: public file upload removed; booking reservation completed via authenticated Applicant Portal.
- **DEF-WP12-04 (Safe Consultant Selection & Availability Validation):**
  - Removed unsafe arbitrary fallback (`consultants[0]`).
  - Added `_find_eligible_consultant()` and `_validate_consultant_for_booking()` in `AppointmentService`.
  - Validates consultant active status, Google calendar sync freshness (`is_calendar_sync_fresh`), active availability rules (`ConsultantAvailabilityRule`), absence of blackouts (`ConsultantBlackout`), external busy blocks (`ExternalCalendarBusyBlock`), and internal booking conflicts.
  - Returns HTTP 503 `CALENDAR_SYNC_STALE` on stale external sync, HTTP 409 `BOOKING_CONFLICT` on blackouts/busy blocks, and HTTP 409 `NO_CONSULTANTS_AVAILABLE` when no eligible consultant exists.
- **DEF-WP12-05 (Hermetic Frontend Integration Tests):**
  - Updated `frontend/tests/bff-appointments-integration.test.ts` to provision dedicated synthetic consultant identities with weekly availability rules and select slots >= 48 hours in the future (`Date.now() + 3 * 86400000`).
  - Completely eliminated non-deterministic slot collisions and false-positive 24-hour notice failures across repeated test executions (verified 3/3 consecutive passing runs).
- **DEF-WP12-06 (Configurable Minimum Booking Notice):**
  - Added `min_booking_notice_hours: int = Field(default=2, ge=0, le=168)` to `Settings` in `backend/app/core/config.py`.
  - Wired into `AvailabilityService` and `AppointmentService` for booking and reschedule validations.
  - Documented as an unratified technical default pending formal Project Owner ratification under `LBV-07`.
- **Verification Evidence:**
  - Backend: 55/55 pytest tests passing against PostgreSQL 16 (12 appointment tests in `backend/tests/test_wp12_appointments.py`).
  - Frontend: 62/62 Vitest tests passing (3 consecutive runs), TypeScript typecheck clean, ESLint clean, Next.js production build passing (55 static/prerendered routes).
  - Ruff check & format clean (100 files clean), Mypy clean (81 source files in `app`, 0 errors).
  - Zero commits or pushes; Phase 1 Exit Gate remains `BLOCKED`; $0 AWS spend.

## 2026-11-28 (WP12 — Appointment Scheduling, Timezone-Safe Booking & Google Calendar Integration)
- Implemented complete, local-first appointment scheduling engine and two-way Google Calendar integration (`HM-015`, `HM-016`).
- **PostgreSQL Appointment Schema:** Leveraged existing PostgreSQL 16 schema (`appointments`, `consultation_types`, `consultant_availability_rules`, `consultant_blackouts`, `meeting_details`, `appointment_events`, `external_calendar_connections`, `external_calendar_busy_blocks`, `appointment_external_events`).
- **Timezone-Safe Slot Generation:** Implemented `AvailabilityService` (`backend/app/services/availability_service.py`) using Python standard library `zoneinfo.ZoneInfo` for robust daylight-saving transitions (handling Melbourne AEDT/AEST and Karachi PKT). Subtracted consultant availability rules, blackouts, existing appointments with buffers (`INITIAL_30` = 30m, `STRATEGY_60` = 60m; 0m pre, 15m post), external busy blocks, minimum notice period (2 hours), and enforced fail-closed calendar sync staleness checks (15m SLA).
- **Concurrency & GiST Exclusion Handling:** Implemented `AppointmentService.book_appointment()` (`backend/app/services/appointment_service.py`) with PostgreSQL `btree_gist` exclusion constraint `ex_appointments_no_buffered_overlap` (`23P01` / `ExclusionViolation` caught via nested transaction savepoint and mapped to HTTP 409 `BOOKING_CONFLICT`), `SELECT ... FOR UPDATE` row locks, and `idempotency_key` deduplication.
- **Strict 24-Hour Notice Enforcement:** Enforced strict 24-hour backend notice cutoff for applicant self-service cancellations and reschedules (`starts_at - now < 24h` raises HTTP 422 `LATE_CANCELLATION_DISALLOWED` / `LATE_RESCHEDULE_DISALLOWED`), with staff/admin override bypass for exceptional cases.
- **Mock Google Calendar & Meet Integration:** Built pluggable `CalendarProvider` and `MeetingProvider` protocols (`backend/app/calendar/base.py`), deterministic `MockGoogleMeetProvider` (`https://meet.google.com/xxx-yyyy-zzz`), and stateful `MockGoogleCalendarProvider` (`backend/app/calendar/mock_google.py`). Implemented `CalendarSyncService` (`backend/app/calendar/sync_service.py`) enforcing fail-closed sync status, ODR-002 Option A external deletion policy (detects external deletion, keeps appointment `CONFIRMED`, automatically recreates external event, increments `recreation_count`, and writes audit log), and meeting URL encryption via `LocalFernetEncryptor`.
- **FastAPI Endpoints:** Created 4 routers (`backend/app/api/v1/appointments.py`): public discovery (`/public/booking/*`), applicant appointments (`/applicant/appointments/*`), consultant workspace (`/consultant/*`), and admin management (`/admin/appointments/*`).
- **Next.js 14 BFF & UI:** Created 10 Next.js BFF Route Handlers, updated typed `bffClient` SDK, wired live appointments into `ApplicantPortalPrototype` (with dual timezone display, Google Meet links, and self-service cancellation), and updated `AdminCommandCenterPrototype` (with appointment queue and calendar sync status/manual trigger banner).
- **Verification Evidence:**
  - Backend: 52/52 pytest tests passing against PostgreSQL 16 (including 9 comprehensive appointment suites in `backend/tests/test_wp12_appointments.py`).
  - Frontend: 62/62 Vitest tests passing (including 11 end-to-end BFF integration tests in `frontend/tests/bff-appointments-integration.test.ts`).
  - Tooling: Ruff check clean, Ruff format clean, Mypy clean (81 source files in `app`, 0 errors), Next.js typecheck clean, ESLint clean, Next.js production build passing (55 static/prerendered routes).
  - Preserved all prior security foundations; zero AWS spend; Phase 1 Exit Gate remains `BLOCKED`.


## 2026-11-28 (WP11B — Targeted Document Security & Concurrency Remediation)
- Resolved defects from independent WP11A acceptance audit (`DEF-WP11-01`, `DEF-WP11-02`, `DEF-WP11-04`, `DEF-WP11-05`).
- **DEF-WP11-01 (Consultant Document Listing Authorization Scoping):** Refactored `DocumentService.list_documents_for_admin()` (`backend/app/services/document_service.py`):
  - When `case_id` is supplied by a consultant, the case is verified in PostgreSQL; if not found, returns HTTP 404 (`CASE_NOT_FOUND`); if not assigned to the consultant, returns HTTP 403 (`FORBIDDEN`). If `applicant_id` is passed, it is strictly validated against `case.applicant_id` (returning `[]` if non-matching).
  - When `case_id` is omitted by a consultant, the service queries PostgreSQL for all case IDs assigned to the consultant and scopes the document repository query strictly to `Document.case_id.in_(assigned_case_ids)`. If the consultant has no assigned cases, it returns an empty list `[]` immediately, preventing global document disclosure.
  - Updated `DocumentRepository.list_documents()` (`backend/app/repositories/document_repo.py`) to support `case_ids: Sequence[UUID] | None`.
- **DEF-WP11-02 (Concurrent Version Allocation & Row Locking):** Refactored `DocumentService.upload_new_version()`:
  - Acquired a PostgreSQL row-level lock on the parent document (`select(Document).where(Document.id == document_id).with_for_update()`).
  - Sequentially allocated version numbers within the locked transaction, ensuring concurrent uploads observe committed version numbers and increment monotonically without unique constraint collisions.
  - Added safe compensation and conflict handling: wrapped in `try ... except IntegrityError`, rolling back the transaction, deleting the promoted file in `clean/`, and mapping the error to HTTP 409 Conflict (`VERSION_CONFLICT`).
  - Added multi-threaded concurrent upload test in `backend/tests/test_wp11_documents.py` verifying 5 simultaneous version uploads allocate strictly unique and consecutive versions (2, 3, 4, 5, 6) with 0 collisions.
- **DEF-WP11-05 (Historical Version Download Audit Checksum):** Corrected `DocumentService.download_document()`:
  - When downloading historical versions (`version_number is not None`), the access log and audit record capture the specific historical version's checksum (`v_match.checksum`) and version number, eliminating discrepancies with the master document record.
- **DEF-WP11-04 (Bounded Streaming Upload Size Enforcement):** Added `_read_bounded_upload_file()` in `backend/app/api/v1/documents.py`:
  - Streams upload payloads in 64 KB chunks, immediately raising HTTP 413 (`FILE_TOO_LARGE`) if total bytes exceed `settings.max_upload_size_bytes` (25 MB), preventing excessive memory usage.
- **Architectural Limitations & Legal Qualification:**
  - `DEF-WP11-03`: Documented plaintext-at-rest limitation in local filesystem vault; application-layer envelope encryption or AWS KMS/S3 encryption required before cloud deployment.
  - `DEF-WP11-06`: Documented absence of automated orphan file deletion, proposing a future non-destructive reconciliation worker.
  - Legal Qualification: Explicitly qualified that technical security controls cannot be claimed as Australian Privacy Act 1988 (APP 11) legal compliance without independent review.
- **Verification Evidence:**
  - Backend: 43/43 pytest tests passing against PostgreSQL 16 (including 4 new dedicated WP11B suites: `test_wp11b_consultant_authorization_scoping`, `test_wp11b_concurrent_version_uploads`, `test_wp11b_historical_version_download_checksum`, `test_wp11b_bounded_upload_size_enforcement`).
  - Frontend: 51/51 Vitest tests passing, TypeScript typecheck clean, ESLint clean, Next.js production build passing (49 routes).
  - Ruff check & format clean (91 files), Mypy clean (73 source files in `app`, 0 errors).
  - Zero commits or pushes; Phase 1 Exit Gate remains `BLOCKED`; $0 AWS spend.

## 2026-11-28 (WP11 — Local Private Document Management & Secure Upload Lifecycle)
- Implemented complete, local-first, cloud-portable document management lifecycle for HAMZ Migration (`HM-014`).
- Built storage provider abstraction: `StorageProvider` abstract base class (`backend/app/storage/base.py`) and `LocalFilesystemStorageProvider` (`backend/app/storage/local.py`) storing encrypted/private files under `backend/storage/vault/` with strict directory permissions (`0700` directories, `0600` files), atomic temp-file replace, path traversal defense, and three distinct partitions: `quarantine/`, `clean/`, and `rejected/`. S3 portability preserved via interface.
- Built scanner provider abstraction: `ScannerProvider` abstract base class (`backend/app/scanner/base.py`) and `LocalSignatureAndHeuristicScanner` (`backend/app/scanner/local_scanner.py`) verifying magic byte signatures for PDF (`%PDF-`), PNG, JPEG, and DOCX (`PK\x03\x04`), catching extension/MIME spoofing, enforcing file size limits, detecting the standard EICAR test signature (`INFECTED_EICAR`), and detecting disguised PE/ELF/script executables. Also built `ClamAVScannerProvider` (`backend/app/scanner/clamav.py`) communicating over TCP socket and failing closed on unreachable or timeout.
- Implemented document upload, scanning, promotion, and versioning engine: `DocumentRepository` (`backend/app/repositories/document_repo.py`) and `DocumentService` (`backend/app/services/document_service.py`) providing transactional quarantine-to-clean promotion (`DocStatus.AVAILABLE`, `DocScanStatus.CLEAN`), version bumping with historical version immutability and master pointer updates, compensating cleanup on scanner failures, and tamper-evident append-only access logging (`document_access_logs` with REVOKE UPDATE/DELETE).
- Created versioned FastAPI document endpoints (`backend/app/api/v1/documents.py`):
  - Applicant: `POST /api/v1/applicant/documents/upload` (multipart upload), `POST /api/v1/applicant/documents/{id}/versions` (new version), `GET /api/v1/applicant/documents` (listing), `GET /api/v1/applicant/documents/{id}` (metadata), `GET /api/v1/applicant/documents/{id}/download` (streaming download with `Content-Disposition`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`), `GET /api/v1/applicant/documents/requests` (request listing).
  - Admin: `GET /api/v1/admin/documents` (filtered listing), `GET /api/v1/admin/documents/{id}` (detailed view with version history and scan results), `GET /api/v1/admin/documents/{id}/download` (staff download stream), `POST /api/v1/admin/documents/requests` (request creation), `PATCH /api/v1/admin/documents/requests/{id}` (status update).
- Enforced strict authorization and IDOR protection: `assert_applicant_access()` ensures applicants can only access their own documents, and consultants without `super_admin` are restricted to cases assigned to them.
- Updated Next.js same-origin BFF: added binary streaming and multipart proxying support in `lib/server/backend-proxy.ts`, created 8 Next.js Route Handlers (`app/api/applicant/documents/*`, `app/api/admin/documents/*`), typed SDK interfaces and methods in `lib/bff-client.ts`, and added live document upload/download capabilities into `ApplicantPortalPrototype`.
- Added comprehensive automated test suites:
  - `backend/tests/test_wp11_documents.py`: 9 comprehensive test suites covering storage isolation, magic signatures, ClamAV fail-closed, end-to-end upload/download lifecycle, validation rejections, malware quarantine, document versioning, IDOR defense, and document requests.
  - `frontend/tests/bff-documents-integration.test.ts`: 11 Vitest integration tests covering CSRF enforcement on uploads, multipart binary forwarding, document listing, streaming downloads with nosniff/no-store headers, document request workflows, and origin checks.
- Full verification: 39/39 backend pytest tests, 51/51 frontend vitest tests, `ruff check` (clean), `ruff format` (94 files), `mypy` (73 source files, zero errors), Next.js `typecheck`, `eslint`, and production build (49 routes). Phase 1 Exit Gate remains `BLOCKED`; $0 AWS spend.

## 2026-11-28 (ODR-005 — Local-First, Cloud-Portable Infrastructure & WP11 Authorization)
- Recorded Owner Decision Record `ODR-005` in `project-management/decisions.md`: Approved local-first, open-source development strategy for HAMZ Migration with strict infrastructure provider abstraction.
- Established provider interface requirements (`StorageProvider`, `ScannerProvider`, `EmailProvider`, `KeyManagementProvider`, `JobQueueProvider`, `CacheProvider`, `MetricsProvider`) to ensure zero vendor lock-in and a seamless future migration path to AWS (`S3StorageProvider`, Amazon SES, AWS KMS, etc.) without modifying core business logic.
- Explicitly authorized WP11 (Local Private Document Management) using private filesystem vault (`backend/storage/vault/` with `quarantine/` and `clean/` partitions), PostgreSQL document metadata & version tracking (`documents`, `document_versions`, `document_scan_results`, `document_access_logs`), local ClamAV/signature scanning, authenticated upload/download endpoints, RBAC/ownership guards, and synthetic test documents only.
- Updated `docs/02-system-architecture.md` (§7a), `docs/09-document-management.md` (§2a), `project-management/tasks.md` (`HM-014` moved to `IN_PROGRESS`), and `progress.md`. Reaffirmed Phase 1 Exit Gate remains `BLOCKED` and AWS provisioning/deployment/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP10B — PostgreSQL Concurrency & Transaction Integrity Remediation)
- Resolved WP10-DEF-01 (Concurrent duplicate enquiry prevention): Established canonical duplicate policy as `(email_normalized, category)` within a 10-minute sliding window; telephone is an optional contact field excluded from duplicate hashing. Added PostgreSQL transaction-level advisory lock (`pg_advisory_xact_lock`) in `backend/app/db/locking.py` derived deterministically from SHA-256 of `intake:{email_normalized}:{category}`. Verified via multi-threaded concurrent test that exactly 1 request succeeds (HTTP 201) and all concurrent duplicates are rejected with HTTP 409 (`DUPLICATE_ENQUIRY`).
- Resolved WP10-DEF-02 (Concurrent case reference allocation): Replaced un-locked `MAX(case_reference)` sequence allocation with annual PostgreSQL transaction-level advisory lock on `case_seq:{year}`. Concurrent case creations generate strictly monotonic sequence numbers (`HM-YYYY-XXXX`) without collisions. Handled unexpected database collisions defensively by mapping `IntegrityError` to HTTP 409 (`CASE_REFERENCE_COLLISION`). Verified with multi-threaded test that 5 concurrent case creations allocate 5 consecutive sequence references with 0 collisions.
- Resolved WP10-DEF-03 (Atomic enquiry conversion): Refactored `convert_enquiry_to_case()` to establish a strict single-transaction boundary. Added `commit: bool = True` parameter to repository methods (`enquiry_repo.py`, `case_repo.py`), allowing intermediate operations to execute with `db.flush()` and commit together in a single `db.commit()` managed by `case_service.py`. If internal note creation or audit logging fails, the entire transaction rolls back cleanly (`db.rollback()`), leaving the database with zero partial state changes.
- Added automated regression test suites in `backend/tests/test_wp10_cases_and_intake.py` (`test_wp10b_concurrent_duplicate_enquiry_prevention`, `test_wp10b_concurrent_case_reference_allocation`, and `test_wp10b_atomic_enquiry_conversion_and_rollback`).
- Updated `docs/05-api-specification.md` (§4b), `docs/07-security-requirements.md` (§9b), `project-management/tasks.md` (`HM-013`), `progress.md`, and `changelog.md`. Full verification: 30/30 backend `pytest` tests, 40/40 frontend `vitest` tests, `ruff check`, `ruff format`, `mypy` (61 files, 0 errors), Next.js `typecheck`, `eslint`, and production build (45 routes). Preserved all prior WP9 security foundations, kept **Phase 1 Exit Gate `BLOCKED`**, and AWS/prod/live-OAuth/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP10 — Applicant Intake & Case Management APIs)
- Implemented complete applicant intake and case lifecycle operations in backend FastAPI (`app/schemas/intake.py`, `app/schemas/cases.py`, `app/repositories/enquiry_repo.py`, `app/repositories/case_repo.py`, `app/services/enquiry_service.py`, `app/services/case_service.py`, `app/api/v1/enquiries.py`, `app/api/v1/cases.py`).
- Added duplicate enquiry prevention with a 10-minute sliding window per normalized email, telephone, and enquiry category (`409 Conflict`), along with explicit APP 5 consent verification (`422 Unprocessable Entity`).
- Implemented atomic sequential reference generation for matter cases following the `HM-YYYY-XXXX` format (e.g. `HM-2026-0001`, `HM-2026-0002`).
- Enforced strict staff/applicant separation and confidentiality: internal notes (`internal_notes`) and internal case status (`internal_status`) are strictly excluded from applicant schemas; `CaseClientDetailResponse` only exposes client-approved status and client-visible milestone events; operations staff are denied `internal_note:read` and `internal_note:manage` (403); and consultants without `super_admin` are restricted to cases where `assigned_consultant_id == user.id`.
- Implemented Next.js same-origin BFF route handlers under `frontend/app/api/applicant/enquiries`, `frontend/app/api/applicant/cases`, `frontend/app/api/admin/enquiries`, `frontend/app/api/admin/cases`, `frontend/app/api/admin/cases/[id]/notes`, `frontend/app/api/admin/cases/[id]/tasks`, and `frontend/app/api/admin/tasks/[id]`.
- Expanded `frontend/lib/bff-client.ts` with 12 typed SDK methods and integrated real authenticated data fetching into `ApplicantPortalPrototype` and `AdminCommandCenterPrototype`.
- Added comprehensive test suites: `backend/tests/test_wp10_cases_and_intake.py` (8 lifecycle test phases against PostgreSQL) and `frontend/tests/bff-cases-integration.test.ts` (11 Vitest route handler and client tests).
- Verified `ruff check` (clean), `ruff format` (80 files clean), `mypy` (60 source files, 0 errors), backend `pytest` (27/27 passed), frontend `vitest` (40/40 passed), `npm run typecheck`, `npm run lint`, and `npm run build` (45 routes). Preserved all prior WP9 security foundations, kept **Phase 1 Exit Gate `BLOCKED`**, and AWS/prod/live-OAuth/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP9.5C — CSRF Bootstrap Concurrency Acceptance & Hardening)
- Resolved concurrent CSRF bootstrap race conditions and multi-tab token invalidation identified during concurrency verification of WP9.5B.
- Implemented a dual-hash sliding window in `SessionService.rotate_csrf_token()` (`backend/app/security/sessions.py`) within existing `VARCHAR(128)` column `sessions.csrf_token_hash`: stores `f"{new_hash}{prev_primary}"` (64 chars + 64 chars) with zero database migrations or schema alterations.
- Added PostgreSQL row-level locking (`with_for_update()`) in `rotate_csrf_token()` to eliminate dirty reads and serialize concurrent token rotations across multiple FastAPI workers/threads.
- Updated `constant_time_compare_token_hash()` in `backend/app/security/tokens.py` to evaluate both primary and grace window predecessor hashes in constant time using `hmac.compare_digest` with bitwise OR, preventing timing side-channel leakage.
- Added client-side in-flight request deduplication in `frontend/lib/bff-client.ts` (`inFlightBootstrap` Promise memoization) ensuring multiple mounting React components within a browser tab share a single network call.
- Added monotonic sequence timestamp verification (`lastCsrfTimestamp`) in `setCsrfToken()` preventing out-of-order delayed network responses from regressing in-memory CSRF tokens.
- Added transparent single-retry recovery on `403 CSRF_INVALID` in `bffClient.logout()` and `bffClient.refreshSession()` allowing dormant tabs to self-heal seamlessly.
- Updated `backend/tests/test_wp9_4_auth_api.py` with `test_csrf_bootstrap_concurrency_dual_window` and verified dual-token grace window acceptance and eviction behavior.
- Added Vitest tests in `frontend/tests/bff-auth-integration.test.ts` (test 26 usability verification, test 28 in-flight promise deduplication, test 29 monotonic sequence protection, and test 30 multi-tab dual-token grace window verification).
- Updated `docs/05-api-specification.md` and `docs/07-security-requirements.md` (§6e); preserved all WP9.1–WP9.5B foundations, kept **Phase 1 Exit Gate `BLOCKED`**, and AWS/prod/live-OAuth/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP9.5B — CSRF Browser-Reload Recovery Remediation)
- Resolved the High-severity CSRF recovery defect identified in the WP9.5A audit: implemented dedicated CSRF bootstrap operation via `POST /api/v1/auth/csrf-bootstrap` in FastAPI and `POST /api/auth/csrf-bootstrap` in Next.js Route Handlers.
- Enforced session validation via existing HttpOnly `hamz_session` cookie, mandatory `Origin` header matching allowed origins, same-origin fetch metadata validation (`Sec-Fetch-Site` rejecting `cross-site`), rotation of `csrf_token_hash` in PostgreSQL `sessions` table, and `Cache-Control: no-store` response headers.
- Updated `frontend/lib/bff-client.ts` with `bootstrapCsrf()` and auto-recovery in `logout()` and `refreshSession()`.
- Updated `frontend/components/auth/auth-provider.tsx` with automatic CSRF bootstrap on initialization and `bootstrapCsrf` context handler.
- Added regression tests in `backend/tests/test_wp9_4_auth_api.py` (`test_csrf_bootstrap_lifecycle_and_origin_enforcement`) and `frontend/tests/bff-auth-integration.test.ts` (tests 25, 26, 27). Verified 25/25 backend `pytest` tests, 26/26 frontend `vitest` tests, `npm run typecheck`, `npm run lint`, and `npm run build` (41 routes).
- Updated `docs/05-api-specification.md` (§4a) and `docs/07-security-requirements.md` (§6d); kept **Phase 1 Exit Gate `BLOCKED`** and AWS/prod/live-OAuth/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP9.5 — Next.js BFF Integration & End-to-End Session Handshake)
- Implemented same-origin Next.js BFF route handlers under `frontend/app/api/auth/*` (`register`, `verify-email`, `login`, `mfa/challenge`, `mfa/verify`, `mfa/enroll`, `mfa/confirm`, `mfa/remove`, `me`, `logout`, `sessions/revoke-all`, `password-reset/request`, `password-reset/confirm`, `password/change`, `refresh`) and protected proxy routes (`/api/applicant/profile/[id]`, `/api/admin/audit-logs`).
- Implemented server-side backend proxy in `frontend/lib/server/backend-proxy.ts` (using `INTERNAL_API_BASE_URL`, server-to-server HttpOnly cookie forwarding, request Origin validation, `Cache-Control: no-store`, and fail-safe 503 error handling).
- Implemented browser-facing API client in `frontend/lib/bff-client.ts`, React `AuthProvider` / `useAuth()` hook in `frontend/components/auth/auth-provider.tsx`, and wrapped root application layout.
- Added public authentication pages (`/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`) and reusable UI forms (`LoginForm`, `RegisterForm`, `VerifyEmailView`, `ForgotPasswordForm`, `ResetPasswordForm`, `MfaChallengeForm`).
- Integrated session awareness and RBAC into `ApplicantPortalPrototype` (live authenticated applicant header, sign out action, IDOR guard) and `AdminCommandCenterPrototype` (mandatory staff MFA gate, 403 Forbidden denial for applicants, live staff identity display).
- Updated `docs/05-api-specification.md` (§4a), `docs/07-security-requirements.md` (§6c), `frontend/.env.example`, `project-management/tasks.md` (`HM-010`, `HM-011`, `HM-012`), `progress.md`, and `changelog.md`.
- Added 13-test end-to-end BFF integration test suite in `frontend/tests/bff-auth-integration.test.ts`. Verified `23/23` passing `vitest` tests, `npm run typecheck`, `npm run lint`, `npm run build` (40 routes), backend `24/24` `pytest` tests, `ruff`, and `mypy` (54 source files); kept **Phase 1 Exit Gate `BLOCKED`** and AWS/prod/live-OAuth/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP9.4 — Authentication & RBAC API Endpoints)
- Implemented versioned authentication HTTP endpoints in `backend/app/api/v1/auth.py` (`register`, `verify-email`, `login`, `mfa/challenge`, `mfa/verify`, `me`, `logout`, `sessions/revoke-all`, `password-reset/request`, `password-reset/confirm`, `password/change`, `mfa/enroll`, `mfa/confirm`, `mfa/remove`, `refresh`) and protected demo routes in `backend/app/api/v1/protected.py`.
- Implemented `AuthService` (`backend/app/services/auth_service.py`), Pydantic schemas (`backend/app/schemas/auth.py`), and CSRF verification dependency `require_csrf` (`backend/app/security/rbac.py`).
- Configured CORS middleware with credentials protection (`backend/app/core/config.py`, `backend/app/main.py`).
- Updated `docs/05-api-specification.md`, `docs/07-security-requirements.md` (§6b), `tasks.md` (`HM-010`, `HM-011`, `HM-012` marked `DONE` for local engineering), `progress.md`, and `changelog.md`.
- Added endpoint integration test suite `backend/tests/test_wp9_4_auth_api.py`. Verified `ruff check .`, `ruff format --check .`, `mypy app` (54 source files), and `24/24` `pytest` tests against running local Docker PostgreSQL 16; kept WP9.5 pending, **Phase 1 Exit Gate `BLOCKED`**, and AWS/prod/live-OAuth/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP9.3 — RBAC Dependency Guards & Security Audit Service)
- Implemented centralized RBAC dependencies in `backend/app/security/rbac.py` (`get_current_user`, `require_permission` with `all`/`any` semantics, `require_roles`, and `assert_applicant_access` ownership/IDOR guard) and append-only `AuditService` in `backend/app/security/audit.py`.
- Updated `docs/06-rbac-permission-matrix.md` (§9), `docs/07-security-requirements.md` (§9a), `tasks.md` (`HM-011`, `HM-012`), `progress.md`, and `changelog.md`.
- Verified `ruff check .`, `mypy app` (50 source files), and `22/22` `pytest` tests against running local Docker PostgreSQL 16; kept WP9.4–9.5 pending, **Phase 1 Exit Gate `BLOCKED`**, and AWS/prod/live-OAuth/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP9.2 — Password Hashing, MFA & Secure Session Core)
- Added `argon2-cffi`, `pyotp`, and `cryptography` to `backend/pyproject.toml` and implemented `backend/app/security/` (`passwords.py`, `encryption.py`, `tokens.py`, `sessions.py`, `mfa.py`, `auth_tokens.py`, `login_guard.py`) reusing `0001`–`0008` schema with zero extra migrations.
- Updated `backend/app/core/config.py` (fail-safe non-local secret validation), `backend/app/core/logging.py` (OTP/CSRF/session/recovery-code redaction), `.env.example`, and `docs/07-security-requirements.md`.
- Verified `ruff check .`, `mypy app` (48 source files), and `19/19` `pytest` tests against local Docker PostgreSQL 16; kept WP9 incomplete, **Phase 1 Exit Gate `BLOCKED`**, and AWS/prod/live-OAuth/real-PII `NOT AUTHORIZED`.

## 2026-11-28 (WP9.1 — Database Permissions & Security Hardening)
- Added migration `0008_rbac_lockout_append_only` (`backend/alembic/versions/0008_rbac_permissions_lockout_append_only.py`): idempotent seeding of all 32 `docs/06` permissions and least-privilege `role_permissions` mappings, `users.failed_login_count` (`>= 0`) + `users.locked_until`, and `REVOKE UPDATE, DELETE ON document_access_logs, consent_records FROM hamz_app`.
- Updated `backend/app/models/identity.py`, `docs/04a-erd-and-schema-spec.md` (`effective_starts_at`/`effective_ends_at` + `failed_login_count`/`locked_until`), `docs/06-rbac-permission-matrix.md` (least-privilege seeding note), and `docs/07-security-requirements.md` (§6a timed lockout policy & `user_mfa_methods.created_at` note).
- Verified `0008` upgrade/downgrade/upgrade cycle, `ruff check .`, `mypy app`, and `13/13` `pytest` tests against local Docker PostgreSQL 16; kept WP9 incomplete, **Phase 1 Exit Gate `BLOCKED`**, `ADR-012` `OPEN`, and `LBV` items `PENDING`.

## 2026-11-28 (WP8 — Authorized Local Engineering Exception & Google-Only Reconciliation)
- Recorded `ODR-004` (2026-11-28, Project owner) establishing **Google Calendar + Google Meet (with manual fallback)** as the sole external calendar/meeting direction and excluding Microsoft Outlook, Graph, Entra ID, Teams, and Azure from the active architecture (`decisions.md`, `README.md`, `docs/02`, `docs/04a`, `docs/07`, `docs/08`, `docs/10`, `docs/14`, `docs/16`, `LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md`).
- Implemented local-only `backend/` FastAPI foundation (`app/core/`, `app/db/`, `app/models/`, `app/schemas/`, `app/repositories/`, `app/services/`, `app/integrations/calendar/google_calendar.py`, `app/integrations/meetings/google_meet.py`, `app/workers/outbox.py`, `app/api/v1/health.py`, `app/api/v1/public.py`) with zero AWS resources, zero live Google OAuth credentials, and zero Microsoft dependencies.
- Created `docker-compose.yml`, `.env.example`, `docker/postgres/init-roles.sql`, and all 7 `HM-004` Alembic migrations (`0001`–`0007`), verified against local Docker PostgreSQL 16 (`alembic upgrade/downgrade/upgrade`, `10/10` `pytest`, `ruff`, `mypy`, and containerized `/api/v1/health` + `/api/v1/ready`).
- Created `.github/workflows/ci.yml` (backend/frontend CI + Gitleaks, Semgrep, Trivy) and `frontend/lib/api-client.ts` + `frontend/.env.example` local API wiring; preserved all existing frontend pages (`vitest` `10/10`, `next build` 19 routes).
- Kept **Phase 1 Exit Gate `BLOCKED`**, `ADR-012` `OPEN`, `LBV-01`–`LBV-06` & `LBV-09`–`LBV-14` `PENDING`, and **AWS provisioning / production deployment / public launch / real PII `NOT AUTHORIZED`**.

## 2026-11-28 (`ODR-003` — WP7 Technical/Product Defaults Recorded)
- Recorded `ODR-003` (2026-11-28, Project owner) approving WP7 recommended defaults for `LBV-07` (30m Initial + 60m Strategy consultations, free Release 1, 0m/15m buffers, 24h cutoff), `LBV-08` (`Skills in Demand (Subclass 482)` naming baseline), `LBV-12` (HAMZ-owned Google Cloud & Microsoft Entra OAuth app baseline), and `ADR-012` (configurable 7-year retention technical default with auto-purge disabled).
- Kept `LBV-01`–`LBV-06`, `LBV-09`–`LBV-14`, and `ADR-012` legal basis open/pending actual ABN/MARA/legal documentation; **Phase 1 Exit Gate remains `BLOCKED`** and **Phase 2 remains `NOT AUTHORIZED`**.

## 2026-11-28 (WP6 Approved & WP7 Initiated)
- Recorded explicit owner approval of `HM-004` (**`DONE`** as Phase 1 design/ERD baseline in `docs/04a-erd-and-schema-spec.md`, `README.md`, `LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md`, `tasks.md`, and `progress.md`; migration authoring/execution remains gated on Phase 1 Exit Gate & `ADR-012`).
- Initiated **WP7** (`LBV-01`–`LBV-14` & `ADR-012` legal/business validation) while keeping `ADR-012` `OPEN`, `LBV-01`–`LBV-14` `PENDING`, **Phase 1 Exit Gate `BLOCKED`**, and **Phase 2 `NOT AUTHORIZED`**.

## 2026-11-28 (WP6 — `HM-004` Schema Remediation & WP5A Cleanups)
- Applied all 9 WP1 `HM-004` schema conditions and WP5A audit cleanups to `docs/04a-erd-and-schema-spec.md`: updated §1 ERD with the 6 calendar-sync/availability tables, added `consent_records` non-null subject `CHECK`, `cases.source_enquiry_id` + `UNIQUE(id, applicant_id)`, `documents`/`document_versions` `storage_prefix` + per-version scan/status + composite `(case_id, applicant_id)` FK, `document_access_logs` nullable FK + UUID snapshots + `is_tombstoned`, `appointment_external_events.last_synced_hash`, §4 composite/partial indexes, and §5 `btree_gist` + `set_updated_at()` + `migration_owner`/`app_user` role split.
- Added echo-webhook loop suppression to `docs/08-appointment-workflow.md` (§7) and historical-context banner above §2 in `docs/16-adr-004-scheduling-comparison.md`.
- Kept `HM-004` **`IN_REVIEW`** (awaiting explicit owner approval), `ADR-012` **`OPEN`**, `LBV-01`–`LBV-14` **`PENDING`**, and **Phase 1 Exit Gate `BLOCKED`** (zero SQL executed, zero Alembic migrations created).

## 2026-11-28 (WP5 — Owner Decision Recording & Architecture Documentation Reconciliation)
- Recorded `ODR-002` (2026-11-28, Project owner) in `project-management/decisions.md` and reconciled `ADR-004` as **APPROVED — Option A: Custom FastAPI Scheduling Engine with direct Google Calendar API and Microsoft Graph API integrations (mandatory Day-1 two-way sync)**, explicitly documenting the correction of the earlier agent-generated `b4a8042` `.ics`-only approval without attributing WP5's approval to `b4a8042`.
- Documented the three owner-approved scheduling policies across `decisions.md`, `docs/08-appointment-workflow.md`, and `docs/16-adr-004-scheduling-comparison.md`: Sync Failure = **Option A (Fail Closed)**; External Deletion = **Option A (Preserve & Automatically Recreate)**; Video Meeting Links = **Option C (Both Automatic & Manual Links)**.
- Reconciled `docs/02-system-architecture.md`, `docs/04a-erd-and-schema-spec.md` (`HM-004` preserved `IN_REVIEW` with 9 WP1 conditions + 14 Day-1 calendar-sync design requirements), `docs/10-data-residency-compliance.md` (explicit cross-border Google/Microsoft APP 8 flow), `docs/14-aws-architecture-and-cost-analysis.md`, `README.md`, `project-management/LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md`, `project-management/tasks.md`, and `project-management/progress.md`.
- Kept `ADR-012` `OPEN`, `HM-004` `IN_REVIEW`, `LBV-01`–`LBV-14` `PENDING`, **Phase 1 Exit Gate `BLOCKED`**, and **Phase 2 `NOT AUTHORIZED`** (zero code, migrations, AWS resources, or commits/pushes).

## 2026-11-28 (Phase 1 Closure Execution Sprint — Work Package 1)
- Completed read-only Git reconciliation verifying `HEAD` (`b4a8042`) == `origin/main` (`b4a8042`), commit `4292777` (Milestone 2 UI prototypes), and commit `b4a8042` discrepancy against WP1's confirmed position (`ADR-004` `OPEN`, `HM-004` `IN_REVIEW`).
- Completed `HM-004` technical database review across all 33 tables in `docs/04a-erd-and-schema-spec.md`: verdict **APPROVE WITH CONDITIONS** (9 concrete findings logged without live DB/Alembic execution).
- Reconciled `tasks.md` and `progress.md` to restore `HM-004` to `IN_REVIEW`, keep `ADR-004` and `ADR-012` `OPEN` in active tracking, keep `LBV-01`–`LBV-14` `PENDING`, keep `HM-008`/`HM-009` `IN_PROGRESS` (UI prototypes only), and keep **Phase 1 Exit Gate `BLOCKED`** (leaving all frozen files untouched and `0` Git changes staged/committed).

## 2026-11-28 (Owner Approval — ADR-004, HM-004, Merged README)
- Recorded owner approval of `ADR-004` (**Custom FastAPI Scheduling Module**, Admin-configured availability + Amazon SES `ap-southeast-2` `.ics` invites) in `decisions.md`, `docs/08-appointment-workflow.md`, `docs/10-data-residency-compliance.md`, and `docs/16-adr-004-scheduling-comparison.md`.
- Marked `HM-004` (33-table ERD/schema in `docs/04a-erd-and-schema-spec.md`) as `DONE` in `tasks.md`; updated `README.md` with approved `ADR-004` and `HM-004` status (retaining `README copy.md` intact).
- Kept `ADR-012` `OPEN`, `LBV-01`–`LBV-14` `PENDING`, and **Phase 1 Exit Gate `BLOCKED`**.

## 2026-11-28 (Phase 1 Closure Readiness Review & Tracking Reconciliation)
- Conducted full Phase 1 Closure Readiness Review across all governance, architecture, compliance, and frontend evidence; confirmed **Phase 1 Exit Gate remains `BLOCKED`**.
- Reconciled `project-management/tasks.md` and `project-management/progress.md` to align `HM-001` (`DONE`), `HM-004` (`IN_REVIEW`), `HM-002`/`HM-003`/`HM-005` (`BLOCKED`), and `HM-008`/`HM-009` (`IN_PROGRESS` under explicit local UI prototype exception; Portal/Admin prototypes explicitly marked non-production).
- Recorded Milestone 2 verification evidence (`vitest` 10/10, `next build` 19 static routes, local commit `4292777`, `origin/main` `0abe967`) and documented `PROJECT_ANALYSIS.md` checklist lag without altering frozen files.

## 2026-11-28 (Authorized Local Frontend Milestone 2 — HM-008 / HM-009 UI Prototypes)
- Implemented interactive 5-step Smart Assessment UI (`/smart-assessment`), client-side validated Contact & Enquiry UI (`/contact`), provider-independent dual-timezone Consultation Booking UI (`/book-consultation`), Applicant Portal prototype (`/portal`, `/portal/dashboard`), and Admin Command Center prototype (`/admin`, `/admin/dashboard`) using fictional data only.
- Removed actual MARN number (`2619642`) and unverified personal name from public-facing UI, replacing them with explicit `[Pending Verification]` placeholders; labeled `/privacy`, `/terms`, and `/disclaimer` as `UNVERIFIED LEGAL DRAFT`.
- Enforced `ADR-016` (zero public file inputs), `ADR-004` (`OPEN`), `ADR-007` (email-only, no WhatsApp), and `ADR-015` (`AWS CloudFront + WAF` planned in Admin prototype).
- Added Milestone 2 interactive and security tests (`tests/milestone2-flows.test.tsx`); verified `typecheck`, `lint`, `vitest` (10/10 passing), and `next build`.

## 2026-11-28 (Authorized Local Frontend Development — HM-008)
- Scaffolded `frontend/` (`Next.js 16.4.6`, `React 19.3.1`, `TypeScript 5.9.3`, `Tailwind CSS 4.3.5`, `Vitest 5.1.2`, `@fontsource/playfair-display`, `@fontsource/inter`, `lucide-react`).
- Implemented design tokens (`styles/tokens.css`, `styles/globals.css`), `SiteHeader`, `SiteFooter`, reference-matched homepage (`HeroSection`, `VisaPathwaysSection`, `TrustCredentialsSection`, `CoreServicesSection`, `HowItWorksSection`, `ConsultantProfileSection`, `AssessmentCtaSection`, `OfficeContactSection`), reusable UI primitives, and honest placeholder subroutes.
- Enforced `ADR-016` (zero public file inputs), kept `ADR-004` `OPEN`, kept `LBV-01`–`LBV-14` as explicit placeholders, and introduced zero AWS dependencies.
- Verified `npm run typecheck`, `npm run lint`, `npm test` (5/5 passing), and `npm run build` (15 static routes).

## 2026-11-28 (ODR-001 Reconciliation & Exit Gate Prep)
- Authored `docs/16-adr-004-scheduling-comparison.md` evaluating self-hosted Cal.com in `ap-southeast-2` vs a custom FastAPI scheduling module across residency, calendar sync, security, ops, concurrency, and AWS cost drivers (`ADR-004` preserved `OPEN`).
- Added `ODR-001` post-baseline status note to `project-management/PROJECT_ANALYSIS.md`.
- Recorded Owner Decision Record `ODR-001` in `project-management/decisions.md` (`ADR-003`, `005`, `006`, `007`, `008`, `015`, `016` approved in principle; `ADR-004` preserved `OPEN`; strict Australian data residency requirement added).
- Reconciled `docs/02-system-architecture.md`, `docs/04a-erd-and-schema-spec.md`, `docs/08-appointment-workflow.md`, `docs/10-data-residency-compliance.md`, `docs/14-aws-architecture-and-cost-analysis.md`, and `docs/15-design-system-and-ui-conflicts.md` with `ODR-001`.
- Merged `README copy.md` into `README.md` for review (preserving `README copy.md` until verified).
- Created `project-management/LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md` (`LBV-01`..`LBV-14`).
- Updated `project-management/tasks.md` and `project-management/progress.md`; kept Phase 1 Exit Gate blocked.

## 2026-11-28
- Updated `.gitignore` to remove blanket `*.md`, `**/*.md`, and image exclusions so documentation, ADRs, project-management records, and `reference_ui/` mockups can be version-controlled (while retaining secret/env/build/Terraform-state exclusions).
- Created `project-management/PHASE_1_DECISION_BRIEFS.md` with structured decision briefs (`ADR-003`–`ADR-008`, `ADR-015`, `ADR-016`), legal/business verification checklist, Australian data-residency/subprocessor matrix, and owner sign-off checklist.
- Recorded `help_level = HIGH` in `AGENTS.md` and `GEMINI.md`.
- Completed repository baseline audit (`HM-001`) and Phase 1 checklist in `project-management/PROJECT_ANALYSIS.md`.
- Added system, document-upload, and VPC topology Mermaid diagrams to `docs/02-system-architecture.md` and `docs/03-network-architecture.md`.
- Added AWS service selection, justification, and cost-optimization specification in `docs/14-aws-architecture-and-cost-analysis.md`.
- Defined 33-table reviewed ERD and migration-ready PostgreSQL schema specification (`HM-004`) in `docs/04a-erd-and-schema-spec.md` and linked from `docs/04-database-design.md`.
- Expanded `docs/06-rbac-permission-matrix.md` with granular permission codes and resource-ownership policies.
- Added draft data-flow and subprocessor register (`HM-005` prep) in `docs/10-data-residency-compliance.md`.
- Documented Reference UI design tokens and UI-vs-docs conflicts in `docs/15-design-system-and-ui-conflicts.md`.
- Updated `project-management/tasks.md`, `project-management/decisions.md` (`ADR-015`..`ADR-017`), and `project-management/progress.md`.

## 2026-11-26
- Created initial HAMZ Migration documentation baseline from the supplied system architecture and technical design.
- Added product requirements, system/network architecture, database/API design, RBAC, security, appointment and document workflows, compliance, CI/CD, testing and operations specifications.
- Added eight-phase roadmap, implementation work breakdown, task register, progress baseline and architecture decision register.
- Marked implementation status as unknown because no source repository was supplied.
