# HAMZ Migration — Eight-Phase Roadmap

## Phase 1 — Discovery and architecture
- Finalise business requirements.
- Confirm consultation types.
- Define roles and permissions.
- Define data model.
- Create architecture diagrams.
- Confirm data-location requirements.
- Approve reference UI and design system.
**Exit gate:** owner-approved requirements, open-decision register and architecture baseline.

## Phase 2 — Infrastructure and security
- AWS account and environment structure.
- VPC, subnets and security groups.
- EC2, RDS and S3.
- KMS and Secrets Manager.
- Docker configuration.
- GitHub Actions and ECR.
- Staging environment.
**Exit gate:** reproducible staging deployment, network/security review and secrets workflow.

## Phase 3 — Public website
- Homepage and consultant profile.
- Services/visa pathways and Study in Australia.
- Contact page and enquiry capture.
- Smart assessment.
- SEO and responsive design.
**Exit gate:** approved content, accessibility and functional acceptance.

## Phase 4 — Authentication and permissions
- Registration, login/logout and password reset.
- Email verification.
- Admin MFA.
- RBAC and resource-level checks.
- Applicant portal authentication.
- Session management and audit logging.
**Exit gate:** permission matrix tests, session security and negative IDOR tests.

## Phase 5 — Applicant and document management
- Applicant profiles and enquiry management.
- Case management.
- S3 integration and secure upload.
- Malware scanning.
- Document requests.
- Internal notes.
**Exit gate:** secure document lifecycle and applicant isolation tests.

## Phase 6 — Appointment engine
- Provider selection and integration.
- Consultation categories and availability.
- Booking confirmation.
- Reschedule/cancel.
- Time-zone conversion.
- Meeting integration.
- Reminders and webhook processing.
**Exit gate:** concurrency, webhook replay and timezone tests.

## Phase 7 — Testing and hardening
- Unit, integration and E2E testing.
- Permission and security testing.
- Load testing.
- Backup restoration.
- Deployment rollback testing.
- Privacy/compliance review.
**Exit gate:** production readiness evidence and signed risk acceptance.

## Phase 8 — Production launch
- Production deployment.
- Domain and SSL verification.
- WAF activation.
- Monitoring and alerting.
- Search Console and Business Profile.
- Consultant acceptance.
- Go-live and hypercare.
**Exit gate:** owner go-live approval and operational handover.

## Release scope
Initial release includes public website, assessment, enquiries, booking, consultant dashboard, applicant portal, private document upload, RBAC/MFA, audit logs, basic messaging, basic case management and reminders.

Later/optional: payments, advanced analytics, AI document analysis (after privacy/accuracy review), multiple consultants and advanced workflow automation.

Do not start a later phase until the prior phase's exit criteria are evidenced or an explicit exception is recorded.
