# HAMZ Migration — Remaining Legal, Business & Compliance Verification Checklist

**Phase:** Phase 1 — Discovery and Architecture (`HM-003`, `HM-005`, `ADR-004`, `ADR-012`)  
**Reference:** Owner Decision Record `ODR-001` (2026-11-28)  
**Status:** **OUTSTANDING — REQUIRED BEFORE PHASE 1 EXIT GATE APPROVAL**

> **Notice:** None of the items below may be published as verified business fact or treated as legally compliant until explicitly confirmed by the business owner and/or qualified Australian privacy and migration-law professionals.

---

## 1. Business Identity & MARA Claims (`HM-003`)

| ID | Supplied / Draft Value (Unverified) | Verification Required | Owner / Reviewer | Status |
|---|---|---|---|---|
| **LBV-01** | Business Name: `HAMZ Migration` (ABN/ACN/registered entity name not yet recorded) | Confirm legal entity name, ABN/ACN, and trading name | Business Owner | [ ] PENDING |
| **LBV-02** | Consultant Name & Bio: `Hamza Khan` (`reference_ui/schedule.jpeg`, `command center.jpeg`) | Provide approved consultant biography, qualifications, and portrait photo rights | Business Owner | [ ] PENDING |
| **LBV-03** | MARN: `2619642` (`docs/00` §7, `reference_ui/`) | Verify active OMARA registration status and approved MARN/Code of Conduct disclosure wording | MARA Agent / Owner | [ ] PENDING |
| **LBV-04** | Office Address: `Level 26, 360 Collins Street, Melbourne VIC 3000, Australia` | Confirm exact physical address and whether in-person consultations occur there | Business Owner | [ ] PENDING |
| **LBV-05** | Phone & Email: `+61 404 440 440` / `hello@hamzmigration.com` | Confirm operational business phone and monitored inbox | Business Owner | [ ] PENDING |
| **LBV-06** | Office Hours: `Monday–Wednesday, 10 AM–4 PM` | Confirm public office hours vs online consultation availability windows (e.g., PKT/AEST evening slots) | Business Owner | [ ] PENDING |

---

## 2. Services, Consultations & Visa Content (`HM-003`)

| ID | Item | Verification Required | Owner / Reviewer | Status |
|---|---|---|---|---|
| **LBV-07** | Consultation types, durations & pricing (`docs/01` §6) | Approve exact consultation catalogue, durations, buffers, cancellation/rescheduling rules, and free vs paid status (note `ADR-006` defers online payment processing in Release 1) | Business Owner | [ ] PENDING |
| **LBV-08** | Subclass 482 & visa pathways terminology (`home.jpeg`, `docs/01` §3) | Update `"Temporary Skill Shortage Visa"` (Subclass 482) to current **Skills in Demand** terminology and professionally approve all `189`, `190`, `482`, `500`, Study in Australia, and ART & Appeals copy + disclaimers (`docs/10` §7) | MARA Agent / Legal | [ ] PENDING |

---

## 3. Privacy, Australian Residency & Recordkeeping (`HM-005` & `ADR-012`)

| ID | Item | Verification Required | Owner / Reviewer | Status |
|---|---|---|---|---|
| **LBV-09** | **Privacy Policy** (`docs/10` §8) | Draft and legally approve Privacy Policy covering APPs, data collection, security, access/correction, and overseas disclosures | Legal / Privacy Counsel | [ ] PENDING |
| **LBV-10** | **Terms & Conditions + Public Disclaimers** (`docs/01` §3, `docs/10` §8) | Draft and legally approve website Terms, Smart Assessment "not legal advice / no visa outcome guarantee" disclaimer, and booking terms | Legal Counsel | [ ] PENDING |
| **LBV-11** | **APP 5 Collection Notice & Consent Wording** (`consent_records`) | Approve exact collection notice & checkbox wording for contact forms, Smart Assessment, booking, and portal registration | Legal / Privacy Counsel | [ ] PENDING |
| **LBV-12** | **APP 1 / APP 8 International Disclosure & Subprocessors** (`ODR-001` Strict AU Residency) | Review unavoidable cross-border flows (CloudFront edge PoPs, video meetings, CAPTCHA, GitHub CI/CD) and decide `ADR-004` scheduling provider (Self-Hosted Cal.com / Custom in `ap-southeast-2` vs SaaS with APP 8 review) | Owner + Legal Counsel | [ ] PENDING |
| **LBV-13** | **Seven-Year Retention Rule (`ADR-012`)** | Confirm exact retention period after last action, legal holds, client export/transfer process, and auditable disposal under current OMARA Code & Australian law | MARA Agent / Legal | [ ] PENDING |
| **LBV-14** | **External Subprocessors, DPAs & Breach Response** (`docs/10` §8–§10) | Complete processor/subprocessor register, execute DPAs where applicable, and approve Notifiable Data Breaches (NDB) response procedure | Owner + Legal Counsel | [ ] PENDING |

---

## 4. Open Technical & Repository Sign-Offs

- [ ] **ADR-004 (`OPEN`):** Select appointment scheduling architecture compatible with `ODR-001` strict Australian data residency.
- [ ] **README Merge Review:** Confirm merged [README.md](README.md) accurately reflects project state and authorize removal of [README copy.md](README%20copy.md) once reviewed.
- [ ] **Phase 1 Exit Gate Sign-Off:** Explicit owner sign-off unlocking Phase 2 staging infrastructure work.
