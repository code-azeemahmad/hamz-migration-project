# Governance & Decision Register Proposal: ODR-006 (WP14A Deliverable 7)

**Date:** 2026-12-04
**Status:** `PROPOSED — NOT APPROVED`. **Renumbered `ODR-007` (2026-12-04)** because `ODR-006` was assigned to the Phase 1 Exit Gate owner sign-off in `decisions.md`; references to "ODR-006" below mean this proposal (`ODR-007`). Its ADR-009/010/013/017 rows are now decided by `ODR-006`. This document proposes entries for `project-management/decisions.md`, `tasks.md` and `roadmap.md`. **None of those files has been modified.** Once the owner records decisions below, the approved text should be appended to `decisions.md` (preserving all historical records verbatim) and the task register updated.

---

## 1. Proposed Owner Decision Record

### ODR-006 (PROPOSED): AWS-Hosted Production Transition Direction
- **Proposed by:** WP14A planning, per owner direction dated 2026-12-04.
- **Approval authority:** Project owner.
- **Decision status:** `PROPOSED`.
- **Scope:** Changes the project direction from local-only engineering (ODR-005) to a planned, approval-gated transition to AWS-hosted staging and production, using AWS managed services, open-source application technologies and Google integrations. Microsoft remains excluded (ODR-004 unchanged).
- **Proposed decisions:**
  1. Adopt the AWS transition plan (`AWS_PRODUCTION_TRANSITION_PLAN.md`) as the **planning baseline**. Each work package still requires its own explicit authorisation before execution.
  2. **ODR-005 status:** mark ODR-005 as `SUPERSEDED IN PART BY ODR-006 (upon approval)`.
     - **Superseded:** item 5, the blanket *"AWS … NOT AUTHORIZED"* boundary. It is replaced by per-work-package authorisation under ODR-006.
     - **Retained:** items 1–4, local-first development and provider abstraction, which stay in force for development.
     - **Unchanged:** item 6. Live OAuth, real PII and automated deletion remain NOT AUTHORIZED until their own gates.
     - The ODR-005 text is preserved verbatim; only a status annotation and cross-reference are added.
  3. **Roadmap exception:** Phase 2 (Infrastructure & security) is executed **after** Phases 4–6 were completed locally. Record this as an explicit exception per `roadmap.md` ("…or an explicit exception is recorded").
  4. **Phase 6 exit exception:** accept Phase 6 as `CONDITIONALLY COMPLETE (local, mocked-provider scope)`. Carry live Google Calendar/Meet integration and webhook replay tests into WP-AWS-08.
  5. **Synthetic-data-only staging:** AWS staging may be built and operated with **synthetic data only** while the Phase 1 Exit Gate remains BLOCKED. Real applicant PII, live Google OAuth with real clients, and public launch remain gated on HM-003, HM-005 and ADR-012.
  6. **No implied approvals:** this ODR does not approve any legal or business item (LBV-01…LBV-14), any budget, or any AWS spend.

---

## 2. Proposed ADR changes

| ADR | Current status | Proposed change | Rationale |
|---|---|---|---|
| **ADR-003** Initial compute (EC2 + Docker Compose) | APPROVED IN PRINCIPLE (ODR-001) | Mark `SUPERSEDED (upon approval of ADR-019)`; preserve text | Owner direction evaluates ECS Fargate |
| **ADR-019 (new)** Compute platform: Amazon ECS on AWS Fargate (ARM64) with Service Connect | — | `PROPOSED` | Managed containers, no host patching, per-task IAM, rolling rollback; higher compute cost (see plan Part B). EC2 + Compose remains the documented fallback. |
| **ADR-009** Region `ap-southeast-2` | PROPOSED | Propose `APPROVE` | Discovery confirmed the project's selected Region is `ap-southeast-2` and the SCPs technically enforce it. Owner to confirm in AWS Settings. |
| **ADR-010** Reverse proxy | PROPOSED | Propose: **no Nginx**; CloudFront + ALB + Next.js routing | Removes a component |
| **ADR-011** Auth browser pattern (BFF, HttpOnly session) | PROPOSED | Propose `APPROVE` (already implemented in WP9.x) | Ratify the as-built design |
| **ADR-001 / ADR-002** Modular monolith; frontend/backend separation | PROPOSED | Propose `APPROVE` (as built) | Ratify |
| **ADR-013** RPO 1h / RTO 4h | PROPOSED | Owner to approve targets, **noting that single-Region-only is enforced by the account** (no cross-Region DR) | Drives Multi-AZ and NAT decisions |
| **ADR-017** AWS cost baseline | PROPOSED | Replace figures with the verified Pricing Calculator output for the approved architecture | Budget approval |
| **ADR-020 (new)** IaC: Terraform with S3 remote state | — | `PROPOSED` | Consistent with docs/03 and docs/11 |
| **ADR-021 (new)** Background jobs: keep the PostgreSQL transactional outbox; defer SQS | — | `PROPOSED` | Avoids dual-write; revisit triggers listed in plan A.4 |
| **ADR-022 (new)** Production malware scanning: (A) ClamAV on Fargate or (B) GuardDuty Malware Protection for S3 | — | `OPEN` | B requires activating advanced AWS features |
| **ADR-023 (new)** AWS account structure: one project per environment; Paid plan for staging/production; advanced features decision | — | `OPEN` | AWS Organizations unavailable on this account type |
| **ADR-024 (new)** Application field-level encryption via KMS envelope encryption | — | `PROPOSED` | Closes SEC-01/SEC-05; required for Google refresh tokens (ODR-002) |
| **ADR-025 (new)** Google sync mode: push channels + webhook vs polling-only | — | `OPEN` | Determines the webhook scope in WP-AWS-08 |
| **ADR-012** Retention | OPEN | Unchanged (legal) | LBV-13 |

## 3. Documentation conflicts to resolve (reported, not resolved)
1. **AWS Shield:** docs/03 §4 and docs/14 §2 assume Shield Standard; the account type lists AWS Shield as not supported. Confirm with AWS or revise.
2. **Redis placement:** docs/03 §2 (private DB subnets) vs docs/03 §5 and docs/14 (inside Compose). Under ADR-019 the proposal is no Redis initially.
3. **S3 lifecycle:** docs/14 §3.3 Glacier tiers vs FREE-plan denial of `GLACIER`/`DEEP_ARCHIVE` (available after upgrade; retention is legal-blocked anyway).
4. **Environment isolation:** docs/14 §4 "separate account if multi-account approved". This is implemented as separate **projects**, not Organizations accounts.
5. **Compute:** docs/02, 03, 11 and 14 describe EC2 + Compose + SSM deploy; all need revision if ADR-019 is approved.
6. **ODR-005 provider names:** ODR-005 names `GuardDuty / Inspector` scanner adapters; GuardDuty needs advanced features on this account type (ADR-022).

## 4. Proposed task-register additions (`tasks.md`)

| ID | Priority | Work item | Phase | Proposed status |
|---|---|---|---|---|
| HM-021 | P0 | WP14A Phase 6 review & AWS transition planning | 1/6 | IN_REVIEW (this submission) |
| HM-022 | P0 | WP14B pre-cloud security remediation (SEC-01/02/03 …) | 7-prep | READY (on approval) |
| HM-023 | P0 | WP-AWS-01 cloud-ready adapters (S3/SES/KMS/containers) | 2 | BACKLOG |
| HM-024 | P0 | WP-AWS-02 account & governance foundation | 2 | BLOCKED (owner decisions D-06…D-08) |
| HM-025 | P0 | WP-AWS-03…06 staging infrastructure | 2 | BACKLOG |
| HM-026 | P1 | WP-AWS-08 live Google integration + webhooks (Phase 6 exception) | 6 | BLOCKED (LBV-12) |
| HM-006 | P0 | Provision secure staging foundation | 2 | Re-scope to WP-AWS-02…06 |
| HM-018 / HM-019 / HM-020 | P0 | Phase 7/8 items | 7/8 | Map to WP-AWS-09…11 |

## 5. Owner decision checklist

| # | Decision | Needed before | Recommendation |
|---|---|---|---|
| **D-01** | Approve ODR-006 direction (AWS transition as planning baseline) | Any AWS work | Approve |
| **D-02** | ODR-005 partially superseded (item 5 only), history preserved | WP-AWS-02 | Approve |
| **D-03** | Phase 6 conditional completion + exception carried to WP-AWS-08 | Phase 7 planning | Approve |
| **D-04** | Phase 2 out-of-order roadmap exception; synthetic-only staging while the Phase 1 gate is BLOCKED | WP-AWS-02 | Approve |
| **D-05** | Authorise WP13C commit and WP14B (local, $0) | Next engineering step | Approve |
| D-06 | Account structure (3 projects vs 2) and Paid-plan upgrade | WP-AWS-02 | 3 projects |
| D-07 | Activate advanced AWS features (GuardDuty / Security Hub / Macie) | Before real PII | Approve for production |
| D-08 | Budget thresholds and spend-limit policy, after Pricing Calculator verification | WP-AWS-02 | Staging ≈ US$250, production ≈ US$600 (to verify) |
| D-09 | ADR-019 ECS Fargate vs ADR-003 EC2 + Compose | WP-AWS-04 | Fargate |
| D-10 | ADR-009 Region confirmation; ADR-013 RPO/RTO | WP-AWS-03 | Approve `ap-southeast-2`; set targets |
| D-11 | ADR-022 malware scanning option | WP-AWS-01 | A for staging; B for production if D-07 approved |
| D-12 | Network CIDR plan and NAT count | WP-AWS-03 | Engineering to propose for approval |
| D-13 | Domain/registrar, official email (LBV-05), CAPTCHA provider | WP-AWS-05 | Owner |
| D-14 | Live Google OAuth authorisation (test account, staging) | WP-AWS-08 | After LBV-12 |

## 6. Unchanged governance (explicitly preserved)
- Phase 1 Exit Gate: **BLOCKED** (HM-002 partially, HM-003, HM-005).
- LBV-01…LBV-14: **PENDING**. Nothing in WP14A approves any legal or business item.
- ADR-012 / automated deletion: **OPEN / NOT AUTHORIZED**.
- Live OAuth, real applicant PII, production deployment, public launch: **NOT AUTHORIZED**.
- Microsoft services: **EXCLUDED** (ODR-004).
