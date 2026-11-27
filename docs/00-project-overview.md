# HAMZ Migration — Project Overview

## 1. Vision
Build a production-grade digital platform for a migration consultancy, combining a conversion-oriented public website with secure applicant and business-management capabilities.

## 2. Business responsibilities
### Public website
Attract potential applicants, explain migration and education services, establish trust, capture enquiries and convert visitors into consultation bookings.

### Private business platform
Manage applicants, appointments, consultations, documents, assessments, communications, cases and administrative operations.

## 3. Primary application surfaces
- Public website
- Applicant portal
- Consultant/admin dashboard
- Backend platform and integrations

## 4. Architectural principle
The public website must never have direct access to private applicant records. All private operations pass through backend authentication and authorisation. Documents in object storage remain private.

## 5. Intended users
- Super Admin
- Consultant
- Operations Staff
- Document Manager
- Applicant
- Public Visitor

Detailed access rules are in `06-rbac-permission-matrix.md`.

## 6. Target architecture
A modular monolith is recommended for the initial release:
- Next.js + TypeScript frontend
- FastAPI backend
- PostgreSQL as the authoritative structured data store
- Private S3 document storage
- Redis for cache/temporary coordination/rate limiting
- Background workers for asynchronous work
- AWS infrastructure and GitHub Actions delivery

Do not start with microservices.

## 7. Business identity supplied in the source brief
The source architecture supplied:
- Name: HAMZ Migration
- MARN: 2619642
- Melbourne office: Level 26, 360 Collins Street, Melbourne VIC 3000, Australia
- Phone: +61 404 440 440
- Email: hello@hamzmigration.com
- Office hours: Monday–Wednesday, 10 AM–4 PM

These details must be verified by the business owner before publication or operational use.

## 8. Geographic and data-location direction
The source brief proposes AWS Sydney (`ap-southeast-2`) as the primary region. This is a proposed data-location baseline, not a completed sovereignty assessment. Review all processors, backups, logs, support access and third-party integrations.

## 9. Release direction
The first production release is intended to include the public website, smart assessment, enquiries, booking, consultant dashboard, basic applicant portal, secure documents, RBAC/MFA, audit logs and reminders. Advanced messaging, analytics, payments, AI processing and advanced automation are deferred or optional.

## 10. Source and status
This overview is derived from the supplied “HAMZ Migration — Complete System Architecture & Technical Design” brief. It records recommendations, not proof of implementation. See `project-management/decisions.md` for unresolved choices.
