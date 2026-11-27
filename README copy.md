# HAMZ Migration — Project Documentation

This repository contains the project-specific product, architecture, security, delivery, and AI-agent documentation for HAMZ Migration.

## Product overview

HAMZ Migration is planned as a secure, modular, API-driven business platform with four primary surfaces:

1. Public website for service information, trust, SEO, enquiries, assessment and consultation conversion.
2. Applicant portal for profiles, assessments, appointments, documents, cases, messages and notifications.
3. Consultant/admin dashboard for applicant, enquiry, case, appointment, document and operational management.
4. Backend platform providing authentication, authorisation, business logic, integrations, persistence, background processing and auditability.

## Documentation source of truth

- `docs/` contains product and engineering specifications.
- `project-management/` contains roadmap, delivery plan, tasks, decisions and progress.
- `.agents/` contains reusable AI-agent rules and workflows.
- `AGENTS.md`, `GEMINI.md`, and `CLAUDE.md` provide concise entry-point instructions for coding agents.

Read `docs/00-project-overview.md` and `docs/01-product-requirements.md` first.

## Proposed technology baseline

- Frontend: Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui
- Backend: Python FastAPI, Pydantic, SQLAlchemy 2.x, Alembic
- Data: PostgreSQL on AWS RDS; Redis for temporary state and coordination
- Files: private AWS S3 with encryption and controlled access
- Async processing: background workers (Celery or an equivalent)
- Infrastructure: AWS VPC, EC2 initially, Docker, Nginx, CloudFront, WAF, KMS, Secrets Manager
- Delivery: GitHub Actions, ECR, OIDC, Terraform

These are architectural recommendations from the supplied design brief, not evidence that infrastructure or integrations have already been provisioned.

## Important status convention

Every decision must be classified as one of:
- **Baseline** — clearly recommended in the supplied architecture.
- **Proposed** — recommended but requiring owner confirmation or implementation design.
- **Open** — explicitly unresolved.
- **Deferred** — intentionally outside the first release.
- **Verified** — confirmed by implementation, test evidence or authorised business approval.

Do not mark a feature or control Verified merely because it appears in this documentation.

## Getting started

1. Review `docs/00-project-overview.md`.
2. Confirm the open decisions in `project-management/decisions.md`.
3. Review the phased roadmap in `project-management/roadmap.md`.
4. Establish the actual repository structure and record deviations in `docs/02-system-architecture.md`.
5. Implement one approved phase at a time.
6. Update tasks, progress, decision records and relevant specifications with each change.

## Legal and compliance notice

This documentation is an engineering blueprint, not legal advice or a compliance certification. Australian privacy, migration-agent, advertising, record-retention, cross-border data handling and client-consent requirements must be reviewed by appropriately qualified professionals before launch.
