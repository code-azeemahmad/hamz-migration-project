# Architecture Decision Register

Status values: `PROPOSED`, `OPEN`, `APPROVED IN PRINCIPLE`, `APPROVED`, `REJECTED`, `SUPERSEDED`, `DEFERRED`.

---

## Owner Decision Record Summary (`ODR-001` — 2026-11-28)
- **Scope:** Phase 1 technical planning and documentation alignment only. **Not** authorization for AWS provisioning, deployment, or Phase 2+ implementation.
- **Architectural Requirement:** **Strict Australian Data Residency** (`ap-southeast-2` Sydney primary hosting; minimize overseas processing; assess all subprocessors before adoption).
- **Phase 1 Exit Gate:** **REMAINS BLOCKED** pending legal/business verifications (`LBV-01`–`LBV-14` / `HM-003` / `HM-005`) and `ADR-012` retention basis.

| ADR | Decision | Status |
|---|---|---|
| `ADR-003` | Option A — EC2 + Docker Compose | `APPROVED IN PRINCIPLE` (`ODR-001`) |
| `ADR-004` | Custom FastAPI Scheduling Module (Admin availability + SES `.ics` invites, 100% `ap-southeast-2`) | `APPROVED` (2026-11-28) |
| `ADR-005` | Option A — Focused applicant portal MVP | `APPROVED IN PRINCIPLE` (`ODR-001`) |
| `ADR-006` | Option A — Defer appointment payments | `APPROVED IN PRINCIPLE` (`ODR-001`) |
| `ADR-007` | Option A — Amazon SES (`ap-southeast-2`), email only | `APPROVED IN PRINCIPLE` (`ODR-001`) |
| `ADR-008` | Option A — Sequential implementation phases (1 → 8) | `APPROVED IN PRINCIPLE` (`ODR-001`) |
| `ADR-015` | AWS CloudFront + AWS WAF (Cloudflare not approved) | `APPROVED IN PRINCIPLE` (`ODR-001`) |
| `ADR-016` | Option A — Remove document upload from public booking | `APPROVED IN PRINCIPLE` (`ODR-001` CRITICAL SECURITY) |

---

## ADR-001 — Modular monolith
**Status:** PROPOSED  
**Recommendation:** One FastAPI application, one PostgreSQL database, modular business domains and independent background workers.  
**Reason:** Appropriate initial complexity; avoid premature microservices.  
**Revisit when:** scale/team boundaries justify independent services.

## ADR-002 — Frontend/backend separation
**Status:** PROPOSED  
**Decision:** Next.js for presentation; FastAPI for business API.  
**Reason:** Clear presentation/business boundary.

## ADR-003 — Initial compute platform
**Status:** APPROVED IN PRINCIPLE (`ODR-001`)  
**Decision:** Option A — EC2 + Docker Compose initially.  
**Conditions:** Keep application containers stateless where practical and avoid unnecessary infrastructure costs. **No EC2 instances or other AWS resources may be provisioned yet.**

## ADR-004 — Appointment provider
**Status:** APPROVED (2026-11-28)  
**Decision:** **Custom FastAPI Scheduling Module** inside the modular monolith, using Admin-configured consultant availability and Amazon SES (`ap-southeast-2`) `.ics` calendar invites.  
**Reason:** Satisfies `ODR-001` strict Australian data residency (100% booking PII in Sydney RDS), eliminates external scheduling subprocessor exposure and AGPLv3/EE licensing risk, incurs \$0 extra AWS infrastructure cost, and prevents double-booking via PostgreSQL `EXCLUDE USING gist` / `SELECT FOR UPDATE` + `idempotency_key`. See [16-adr-004-scheduling-comparison.md](../docs/16-adr-004-scheduling-comparison.md).

## ADR-005 — Applicant portal scope
**Status:** APPROVED IN PRINCIPLE (`ODR-001`)  
**Decision:** Option A — Focused applicant portal MVP in initial release.  
**Conditions:** Document uploads must follow the authenticated document-management architecture (`docs/09`).

## ADR-006 — Appointment payments
**Status:** APPROVED IN PRINCIPLE (`ODR-001`)  
**Decision:** Option A — Defer appointment payments from the initial release unless the owner explicitly changes this decision.

## ADR-007 — Email and notifications
**Status:** APPROVED IN PRINCIPLE (`ODR-001`)  
**Decision:** Option A — Amazon SES (`ap-southeast-2`), email-only notifications initially.  
**Conditions:** WhatsApp is excluded from the initial release unless separately approved. Never include sensitive personal information or presigned document URLs in notification emails.

## ADR-008 — Initial implementation scope
**Status:** APPROVED IN PRINCIPLE (`ODR-001`)  
**Decision:** Option A — Sequential roadmap Phases 1 → 8. Do not skip approval gates or begin later phases prematurely.

## ADR-009 — AWS region & Australian data residency
**Status:** PROPOSED (`ODR-001` Strict Residency Requirement)  
**Requirement:** Prioritize AWS resources in `ap-southeast-2` (Sydney); keep primary data, RDS, S3, KMS, and backups in Australia where supported; minimize international transfers and document/review all subprocessors before adoption.  
**Note:** Architectural requirement, not a completed legal compliance determination (`HM-005`).

## ADR-010 — Reverse proxy
**Status:** PROPOSED  
**Recommendation:** Nginx only initially; TLS at ALB/ACM.  
**Reason:** Avoid overlapping Nginx/Caddy responsibilities.

## ADR-011 — Authentication browser pattern
**Status:** PROPOSED  
**Recommendation:** same-origin Next.js BFF with secure HttpOnly cookies and backend session/token controls.  
**Confirm:** detailed session, CSRF and refresh-token design in security review.

## ADR-012 — Retention policy
**Status:** OPEN  
**Source note:** design for seven-year record-retention capability after last action was suggested, subject to applicable requirements and professional advice.  
**Action:** obtain legal/professional confirmation before encoding retention rules (`LEGAL_AND_BUSINESS_VERIFICATION_CHECKLIST.md`).

## ADR-013 — Recovery objectives
**Status:** PROPOSED  
**Source targets:** RPO 1 hour; RTO 4 hours.  
**Action:** validate cost and achievable recovery through drills.

## ADR-014 — AI processing
**Status:** DEFERRED  
**Decision:** Do not include AI document analysis, visa eligibility prediction or automated legal recommendations in the initial release. Reassess only with privacy, accuracy, professional and human-review controls.

## ADR-015 — Edge WAF provider
**Status:** APPROVED IN PRINCIPLE (`ODR-001`)  
**Decision:** AWS CloudFront + AWS WAF (`docs/03`, `docs/07`). Cloudflare (`reference_ui/command center.jpeg`) is **not approved** at this stage.

## ADR-016 — Public booking Step 3 document upload
**Status:** APPROVED IN PRINCIPLE (`ODR-001` — CRITICAL SECURITY DECISION)  
**Decision:** Option A — Unauthenticated public document uploads are **prohibited**. Remove Step 3 upload from the public booking flow (`reference_ui/schedule.jpeg`) and require all document uploads to occur inside the authenticated applicant portal with ownership validation, malware scanning, quarantine, and access controls.

## ADR-017 — AWS cost-efficient infrastructure baseline
**Status:** PROPOSED  
**Recommendation:** Single `ap-southeast-2` VPC with free S3 Gateway VPC Endpoint, Redis inside Docker Compose initially, Secrets Manager + SSM Parameter Store split, CloudWatch log retention caps, and single-AZ NAT optimization in staging (`docs/14-aws-architecture-and-cost-analysis.md`). No AWS provisioning authorized yet.
