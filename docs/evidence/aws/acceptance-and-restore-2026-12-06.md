# Synthetic acceptance run and restore drill on AWS (AWS-09 / WP-AWS-04L)

**Environment:** production, `https://hamz.azeemahmad.me`, account `2681····1408`, ap-southeast-2.
**Data rule:** synthetic data only. Names are prefixed `[SYNTHETIC]`. No real passports, identity documents, bank statements or applicant information.
**Before real applicants:** synthetic records are removed with a separately reviewed, owner-approved cleanup procedure. No broad deletion is run without it.

## 1. Automated / operator checks (Claude)

| # | Check | Result |
|---|---|---|
| A1 | GuardDuty Malware Protection, `quarantine/` prefix: EICAR test object | `THREATS_FOUND` within ~10 s |
| A2 | Same, clean text object | `NO_THREATS_FOUND` within ~10 s. Both drill objects then deleted by exact version id; prefix left empty |
| A3 | SES sending from the host role (mailbox simulator) | OK |
| A4 | SES delivery to a sandbox-verified recipient (staff set-password email) | Delivered after the IAM fix (PR #14) |
| A5 | Staff bootstrap, first sign-in MFA enrolment | Owner signed in and enrolled MFA |
| R1–R4 | RDS restore drill | See §3 |

## 2. Journeys (owner plays applicant and staff)

The applicant uses `azeemahmadd9+applicant@gmail.com`. Gmail delivers it to the owner's inbox; while SES is in the sandbox, this address must be verified in SES. Staff use the owner's super admin and consultant account. Tick each step; note anything unexpected.

**Setup (staff)**
1. Staff workspace → Appointments → **My consultation hours**: add hours for the next few weekdays (e.g. Mon–Fri 10:00–16:00 Australia/Melbourne).

**Applicant**

2. `/register` with the applicant address and name `[SYNTHETIC] Test Applicant`. The verification email arrives; the link verifies the account.
3. Sign in. The portal dashboard loads. Sign out and use **Forgot password**: the reset email arrives and the new password works.
4. `/book-consultation`: slots appear only inside the hours from step 1. Book one. A confirmation email arrives, and the booking shows in the portal.
5. Submit an enquiry (contact form or smart assessment) with synthetic details only.

**Staff**

6. Enquiries: the enquiry from step 5 is listed. Convert or link it to a case for the synthetic applicant and assign yourself as consultant.
7. Case: request a document (e.g. "Passport bio page: SYNTHETIC sample").
8. Appointments: the booking from step 4 is listed under you.

**Applicant**

9. Portal → Documents: upload a **made-up** PDF or PNG, such as a page that says "SYNTHETIC SAMPLE". The status moves from scanning to available, usually within a minute.
10. Try to upload a `.exe`, or a `.pdf` that is really a text file. Both are refused.
11. Portal → Messages: send a message to the consultant.

**Staff**

12. Documents: open the uploaded file; it downloads. Accept it or ask for changes.
13. Case: reply to the message, and add an **internal note**. The applicant must not see the internal note (step 14).
14. Update the case status. Then, as the applicant: the new status and the reply are visible, the internal note is not, and the notification emails arrive with no case details in them.
15. Appointments: mark the booking completed or cancelled. The applicant sees the change.

**Security spot checks**

16. While signed in as the applicant, opening `/admin` redirects or is refused.
17. Signed out, `/portal` redirects to sign-in.
18. Five wrong passwords lock the account temporarily, and the lockout message shows.

## 3. RDS restore drill

Point-in-time restore of `hamz-prod` to a temporary instance `hamz-restore-drill`, in the same subnet group, security group and parameter group (`rds.force_ssl`). Verified from the app host with the migration role, then deleted.

| # | Step | Result |
|---|---|---|
| R1 | PITR to the latest restorable time (09:44:08 UTC). Started 09:48:47 UTC; endpoint accepting connections 09:59:01 UTC | **10 min 14 s** to a usable copy (verification +2 min) |
| R2 | Alembic `0013_request_rate_limits` on both. Counts identical (users 1, user_roles 2, audit_logs 7, auth_tokens 3, background_jobs 3, public tables 41) | PASS |
| R3 | `hamz_app` UPDATE/DELETE on `audit_logs`, UPDATE on `document_access_logs`, DELETE on `consent_records`: all `false` on both | PASS |
| R4 | `hamz-restore-drill` deleted at 10:13 UTC (`--skip-final-snapshot --delete-automated-backups`); only `hamz-prod` remains. The `postgres:16-alpine` client image used for the check was removed from the host | PASS |

Verification ran on the app host through SSM Run Command, with the migration credentials from `/etc/hamz/migrate.env` passed in a mode-600 temp file. Only counts and booleans were printed.

**Result:** restore time is about 12 min against the 4 h RTO; data loss window (RPO) was about 5 min (the latest restorable time trailed the request by 4 min 39 s).

**RTO target:** 4 h. **RPO:** PITR, about 5 min.
