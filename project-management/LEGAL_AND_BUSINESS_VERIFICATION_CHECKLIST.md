# HAMZ Migration — Remaining Legal, Business & Compliance Verification Checklist

**Phase:** Phase 1 — Discovery and Architecture (`HM-003`, `HM-005`, `ADR-004`, `ADR-012`)  
**Reference:** Owner Decision Record `ODR-001` (2026-11-28)  
**Status:** **Phase 1 Exit Gate SIGNED OFF BY OWNER WITH CONDITIONS (`ODR-006`, 2026-12-04).** LBV-01–LBV-06 owner-confirmed (LBV-01 partial); LBV-08–LBV-14 DEFERRED as placeholders and still REQUIRED before any real applicant data or public launch.

> **Notice:** None of the items below may be published as verified business fact or treated as legally compliant until explicitly confirmed by the business owner and/or qualified Australian privacy and migration-law professionals.

---

## 1. Business Identity & MARA Claims (`HM-003`)

| ID | Supplied / Draft Value (Unverified) | Verification Required | Owner / Reviewer | Status |
|---|---|---|---|---|
| **LBV-01** | Business Name: `HAMZ Migration` (ABN/ACN/registered entity name not yet recorded) | Confirm legal entity name, ABN/ACN, and trading name | Business Owner | [~] PARTIAL — owner-confirmed trading name `HAMZ Migration` + tagline (`ODR-006`, 2026-12-04); legal entity name & ABN/ACN still to be supplied |
| **LBV-02** | Consultant Name & Bio: `Hamza Khan` (`reference_ui/schedule.jpeg`, `command center.jpeg`) | Provide approved consultant biography, qualifications, and portrait photo rights | Business Owner | [x] OWNER-CONFIRMED (`ODR-006`): Hamza Asghar, "Migration Practitioner"; owner-supplied portrait in use; full biography/qualifications still optional |
| **LBV-03** | MARN: `2619642` (`docs/00` §7, `reference_ui/`) | Verify active OMARA registration status and approved MARN/Code of Conduct disclosure wording | MARA Agent / Owner | [x] OWNER-CONFIRMED (`ODR-006`): MARN 2619642 displayed; independent OMARA register check recommended before launch |
| **LBV-04** | Office Address: `Level 26, 360 Collins Street, Melbourne VIC 3000, Australia` | Confirm exact physical address and whether in-person consultations occur there | Business Owner | [x] OWNER-CONFIRMED (`ODR-006`): Level 26, 360 Collins St, Melbourne VIC 3000 (supersedes the incorrect "Level 14, 333 Collins St" previously in email templates); in-person use still to confirm |
| **LBV-05** | Phone & Email: `+61 404 440 440` / `hello@hamzmigration.com` | Confirm operational business phone and monitored inbox | Business Owner | [x] OWNER-CONFIRMED (`ODR-006`): +61 404 440 440 (phone/WhatsApp), hello@hamzmigration.com, domain hamzmigration.com |
| **LBV-06** | Office Hours: `Monday–Wednesday, 10 AM–4 PM` | Confirm public office hours vs online consultation availability windows (e.g., PKT/AEST evening slots) | Business Owner | [x] OWNER-CONFIRMED (`ODR-006`): Mon–Wed 10am–4pm Melbourne time; closed Thu–Sun |

---

## 2. Services, Consultations & Visa Content (`HM-003`)

| ID | Item | Verification Required | Owner / Reviewer | Status |
|---|---|---|---|---|
| **LBV-07** | Consultation types, durations & pricing (`docs/01` §6) | Approve exact consultation catalogue, durations, buffers, cancellation/rescheduling rules, and free vs paid status (note `ADR-006` defers online payment processing in Release 1) | Business Owner | [x] APPROVED (`ODR-003`: 30m Initial + 60m Strategy, free R1, 0m/15m buffers, 24h cutoff) |
| **LBV-08** | Subclass 482 & visa pathways terminology (`home.jpeg`, `docs/01` §3) | Update `"Temporary Skill Shortage Visa"` (Subclass 482) to current **Skills in Demand** terminology and professionally approve all `189`, `190`, `482`, `500`, Study in Australia, and ART & Appeals copy + disclaimers (`docs/10` §7) | MARA Agent / Legal | [-] DEFERRED — PLACEHOLDER (`ODR-006`; draft in `PHASE_1_LEGAL_COMPLIANCE_DRAFTS.md`, not approved; blocks real PII & public launch) — `ODR-003` partial approval retained |

---

## 3. Privacy, Australian Residency & Recordkeeping (`HM-005` & `ADR-012`)

| ID | Item | Verification Required | Owner / Reviewer | Status |
|---|---|---|---|---|
| **LBV-09** | **Privacy Policy** (`docs/10` §8) | Draft and legally approve Privacy Policy covering APPs, data collection, security, access/correction, and overseas disclosures | Legal / Privacy Counsel | [-] DEFERRED — PLACEHOLDER (`ODR-006`; draft in `PHASE_1_LEGAL_COMPLIANCE_DRAFTS.md`, not approved; blocks real PII & public launch) |
| **LBV-10** | **Terms & Conditions + Public Disclaimers** (`docs/01` §3, `docs/10` §8) | Draft and legally approve website Terms, Smart Assessment "not legal advice / no visa outcome guarantee" disclaimer, and booking terms | Legal Counsel | [-] DEFERRED — PLACEHOLDER (`ODR-006`; draft in `PHASE_1_LEGAL_COMPLIANCE_DRAFTS.md`, not approved; blocks real PII & public launch) |
| **LBV-11** | **APP 5 Collection Notice & Consent Wording** (`consent_records`) | Approve exact collection notice & checkbox wording for contact forms, Smart Assessment, booking, and portal registration | Legal / Privacy Counsel | [-] DEFERRED — PLACEHOLDER (`ODR-006`; draft in `PHASE_1_LEGAL_COMPLIANCE_DRAFTS.md`, not approved; blocks real PII & public launch) |
| **LBV-12** | **APP 1 / APP 8 International Disclosure & Subprocessors** (`ODR-001`, `ODR-002`, `ODR-004`) | Review unavoidable cross-border flows (CloudFront edge PoPs, **Google Calendar API Day-1 two-way sync**, **Google Meet** video meetings, CAPTCHA, GitHub CI/CD; Microsoft excluded per `ODR-004`), verify Google Sensitive Scope Verification & quota/account readiness, and approve APP 8 subprocessor disclosures | Owner + Legal Counsel | [-] DEFERRED — PLACEHOLDER (`ODR-006`; draft in `PHASE_1_LEGAL_COMPLIANCE_DRAFTS.md`, not approved; blocks real PII & public launch) |
| **LBV-13** | **Seven-Year Retention Rule (`ADR-012`)** | Confirm exact retention period after last action, legal holds, client export/transfer process, and auditable disposal under current OMARA Code & Australian law | MARA Agent / Legal | [-] DEFERRED — PLACEHOLDER (`ODR-006`; draft in `PHASE_1_LEGAL_COMPLIANCE_DRAFTS.md`, not approved; blocks real PII & public launch) |
| **LBV-14** | **External Subprocessors, DPAs & Breach Response** (`docs/10` §8–§10) | Complete processor/subprocessor register, execute DPAs where applicable, and approve Notifiable Data Breaches (NDB) response procedure | Owner + Legal Counsel | [-] DEFERRED — PLACEHOLDER (`ODR-006`; draft in `PHASE_1_LEGAL_COMPLIANCE_DRAFTS.md`, not approved; blocks real PII & public launch) |

---

## 4. Open Technical & Repository Sign-Offs

- [x] **ADR-004 (`APPROVED` via `ODR-002`, 2026-11-28):** Option A — Custom FastAPI Scheduling Engine with direct Google Calendar & Microsoft Graph Day-1 two-way sync approved by Project Owner (subject to security, privacy, reliability, and `LBV-11`/`LBV-12`/`LBV-14` requirements).
- [-] **ADR-012 (`OPEN`, DEFERRED — PLACEHOLDER per `ODR-006`):** Confirm legal/OMARA basis for 7-year retention vs deletion rules (`LBV-13`).
- [x] **HM-004 (`DONE` / Approved Design Baseline, 2026-11-28):** Updated schema specification ([docs/04a-erd-and-schema-spec.md](docs/04a-erd-and-schema-spec.md)) approved by Project Owner (migration execution remains gated on Phase 1 Exit Gate & `ADR-012`).
- [x] **README Merge Review (approved by owner, `ODR-006`, 2026-12-04):** Confirm merged [README.md](README.md) accurately reflects project state and authorize removal of [README copy.md](README%20copy.md) once reviewed.
- [x] **Phase 1 Exit Gate Sign-Off:** Signed off by the owner with conditions (`ODR-006`, 2026-12-04): synthetic data only, no public launch, no live OAuth with client data until LBV-08–LBV-14 are professionally approved.
