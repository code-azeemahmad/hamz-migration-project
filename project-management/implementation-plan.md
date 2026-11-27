# Implementation Plan and Work Breakdown

## Delivery principles
- Inspect the current repository before changing structure.
- Build one vertical slice at a time.
- Define API, data and permission contracts before UI integration.
- Keep the modular monolith.
- Add tests alongside implementation.
- Do not deploy to production without approval.

## Workstream A — Foundation
- Repository audit and baseline report
- Environment/configuration strategy
- Frontend/backend scaffolding
- Docker development environment
- PostgreSQL/Alembic foundation
- CI checks and test harness
- Structured logging and health checks

## Workstream B — Public acquisition
- Design tokens and public layout
- Home/about/services/study/contact pages
- Content review and MARN display verification
- Contact enquiry API and persistence
- Smart assessment conditional form
- Consent capture
- SEO metadata, sitemap and robots
- Spam/rate limiting

## Workstream C — Identity and access
- User model and password hashing
- Login/logout/session lifecycle
- Email verification/password reset
- MFA for admin
- RBAC and policy service
- Applicant ownership/assignment checks
- Audit events
- Negative access tests

## Workstream D — Applicant and case operations
- Applicant profile
- Enquiry conversion
- Assessment history
- Case model and state history
- Tasks and internal notes
- Applicant-visible messages
- Portal dashboard

## Workstream E — Documents
- Document metadata and requests
- Presigned upload initiation
- Upload completion verification
- Quarantine and malware scan
- Secure download
- Access logging
- Retention/export design

## Workstream F — Appointments
- Provider evaluation and decision
- Consultation types
- Availability and booking
- Webhook signature/idempotency
- Timezone handling
- Reschedule/cancel history
- Meeting details and reminders

## Workstream G — Release readiness
- E2E and performance tests
- Security verification
- Restore and rollback drills
- Privacy/professional review
- Monitoring and alerting
- Production runbook and training
- Owner acceptance

Each work item must have an owner, priority, dependencies, acceptance criteria and test evidence in `tasks.md`.
