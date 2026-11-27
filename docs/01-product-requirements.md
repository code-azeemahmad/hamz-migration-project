# Product Requirements — HAMZ Migration

## 1. Product goals
1. Establish a credible, professional online presence.
2. Explain migration and education service categories clearly.
3. Convert suitable visitors into enquiries and consultation bookings.
4. Provide applicants with secure access to their own information and documents.
5. Give consultants and authorised staff a central operational workspace.
6. Protect sensitive personal and immigration-related information.
7. Support future growth without premature microservice complexity.

## 2. Personas
- Prospective applicant: researches services and submits an enquiry or assessment.
- Existing applicant: manages their profile, appointments, documents, cases and messages.
- Consultant: assesses enquiries, manages clients/cases, appointments and documents.
- Operations staff: handles permitted enquiries and appointment operations.
- Document manager: handles authorised document workflows.
- Super Admin: manages users, roles, settings and system operations.

## 3. Public website requirements
Required initial pages:
- Home
- About
- Visa pathways / services
- Study in Australia
- ART & Appeals
- Smart assessment
- Book consultation
- Contact
- Privacy policy
- Terms
- Disclaimer

Homepage content sequence:
1. Header and navigation
2. Hero with primary consultation CTA
3. Trust and credentials
4. Core services
5. How it works
6. Consultant profile
7. Smart assessment CTA
8. Office and contact details
9. Footer

Use responsive, accessible, professional design. Suggested direction: white/warm-neutral backgrounds, dark navy typography, restrained blue/green accent, generous whitespace and clear CTAs. Public and private dashboards should have distinct visual treatments under one brand system.

## 4. Smart assessment
A progressive, conditional questionnaire:
1. Area of interest (e.g. skilled, student, partner/family, visitor, employer-sponsored, refusal/cancellation, other).
2. Current situation (in Australia / outside Australia).
3. Relevant conditional circumstances.
4. Contact details and preferred contact method.
5. Review, privacy acknowledgement, consent to contact and submission confirmation.

The result is an enquiry/assessment record for professional review. It must not make an automated immigration eligibility determination or promise an outcome.

## 5. Enquiries
Distinguish:
- General contact enquiry
- Smart assessment submission
- Existing applicant communication

General form fields: name, email, phone, enquiry category, message, preferred contact method and consent to contact. Do not request passport numbers, detailed sensitive immigration history or document uploads through the public contact form.

Enquiry statuses:
- New
- Under review
- Contacted
- Consultation scheduled
- Converted to applicant
- Closed
- Spam

Support conversion of an enquiry to an applicant without re-keying existing data.

## 6. Consultation booking
Support configurable consultation types, duration, availability, time zone, meeting format, confirmation, rescheduling, cancellation, reminders and provider reconciliation. Suggested initial types/durations:
- Initial consultation — 30 minutes
- Detailed consultation — 60 minutes
- Student consultation — 30 minutes
- ART consultation — 45–60 minutes
- Follow-up — 20 minutes

These are suggestions; owner confirmation is required. Payment is unresolved and not required by default in the initial release.

## 7. Applicant portal
Suggested capabilities:
- Dashboard with status, upcoming appointment, pending documents, activity and next action
- Profile
- Assessment
- Appointments
- Documents
- Cases
- Messages
- Notifications
- Security and settings

Applicants can access only their own permitted data. Client-visible statuses must be deliberately approved for display. Secure messaging should initially be a simple auditable message/notification centre, not real-time chat.

## 8. Consultant/admin dashboard
Suggested areas:
- Dashboard
- Applicants
- Enquiries
- Assessments
- Appointments/calendar
- Cases
- Documents
- Messages
- Tasks
- Users
- Reports
- Audit logs
- Settings

Consultant capabilities include search/filter applicants, view authorised profiles and assessment history, manage cases, request documents, add internal notes, create tasks, schedule consultations and update client-visible progress.

Internal notes must be a separate entity from applicant-visible messages.

## 9. Case management
An applicant may have multiple matters (e.g. student visa, partner visa, ART matter). Maintain cases separately from applicant profiles. Track status history and case events.

Suggested internal lifecycle:
Enquiry received → Initial review → Consultation booked → Consultation completed → Service engagement pending → Active client → Documents requested → Documents received → Under professional review → Further action required → Completed/closed.

These are internal business statuses, not official government application statuses.

## 10. Document management
Support identity, education, employment, English test, financial, family, immigration and other supporting document categories. Consultants can request specific documents and track received/missing states.

Files remain private, are validated and scanned before being marked available, and are accessed through backend-authorised short-lived URLs.

## 11. Notifications
Events include new enquiry, assessment submission, booking confirmation/reschedule/cancellation, document request/upload, consultation reminder and new portal message. Notifications should be queued asynchronously with retries and delivery records.

## 12. SEO and discoverability
Implement SSR/static rendering as appropriate, unique metadata, canonical URLs, sitemap, robots.txt, Open Graph, structured data, breadcrumbs, optimised images, accessible HTML, internal links and redirects. No ranking guarantee is implied. Only publish professionally reviewed, accurate visa content.

## 13. Initial release scope
Include:
- Public website, consultant profile/MARN and service pages
- Smart assessment, contact/enquiry handling
- Appointment booking
- Consultant dashboard
- Applicant portal
- Private S3 upload
- RBAC and administrator MFA
- Audit logs
- Basic secure messaging
- Basic case management
- Automated reminders

## 14. Deferred / optional scope
- Payments (decision required)
- Advanced analytics
- AI document analysis (requires privacy and accuracy review)
- Automated eligibility prediction/legal recommendations (not in initial release)
- Multiple consultant accounts (architecture-ready)
- Advanced workflow automation
- Advanced messaging

## 15. Non-functional requirements
- Confidentiality and least-privilege access
- Integrity and auditability
- Availability and recoverability
- Responsive and accessible user experience
- SEO-friendly public pages
- Maintainable modular code
- Secure deployment and secrets management
- Testability and observability
- Data minimisation and controlled retention

## 16. Acceptance principles
Every feature requires explicit acceptance criteria, tests and evidence. Do not infer acceptance from visual completion alone. Security-sensitive flows require negative permission tests.
