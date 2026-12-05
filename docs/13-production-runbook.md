# Production Operations Runbook

> **ODR-008 lean operations (2026-12-04, not provisioned).** These procedures apply to the
> single EC2 host plus single-AZ RDS design. Fill in resource IDs at WP-AWS-02L.

## 0. ODR-008 procedures

### 0.1 Database bootstrap (once, after Terraform)
1. Connect through SSM port forwarding to RDS, using the master user from Secrets Manager (break-glass only).
2. Create `hamz_migration` (owner of schema `public`) and `hamz_app` (DML only) with strong generated passwords. This mirrors `docker/postgres/init-roles.sql`.
3. Store the connection URLs only in Parameter Store:
   - `/hamz/prod/api/DATABASE_URL` (as `hamz_app`, with `sslmode=require`);
   - `/hamz/prod/migrate/MIGRATION_DATABASE_URL` and `/hamz/prod/migrate/DATABASE_URL` (as `hamz_migration`);
   - `/hamz/prod/api/ALLOWED_ORIGINS` as a JSON list of the public `https://` site origin(s), e.g. `["https://www.example.com.au"]`. The API refuses to start in production with loopback, wildcard or plain-HTTP origins (SEC-10, Phase 7).
4. Set `S3_KMS_KEY_ID` to the KMS key **ARN** (Terraform output `kms_key_arn`). The bucket policy compares ARNs, so an alias will not work.

### 0.2 Restore drills (quarterly, and before go-live)
- **RDS PITR:**
  1. Restore to a new instance at a chosen time.
  2. Point a temporary rehearsal API at it, or `pg_dump` it to verify.
  3. Record the time taken against RTO 4 h.
  4. Delete the restored instance.
- **Documents:** restore an object from a non-current S3 version (30-day window) and check its checksum against `document_versions.checksum`.
- **Logical restores (`pg_dump`/`pg_restore`, e.g. a pre-migration safety copy):** restore into a **bare** database (owner + `GRANT CONNECT` only). Do **not** pre-apply `init-roles.sql`-style default privileges: the dump carries its own, and a pre-configured target re-grants `UPDATE/DELETE` on the append-only tables (`SEC-35`). After any restore, check `has_table_privilege('hamz_app', 'audit_logs', 'UPDATE')` is false (likewise `DELETE`, `document_access_logs`, `consent_records`).
- **Local rehearsal (no cost):** `backend/.venv/bin/python deploy/drills/backup_restore_drill.py --evidence <file>` and `deploy/drills/rollback_drill.py --evidence <file>` automate the restore checks (row counts, grants, document checksums, API smoke) and the release rollback (previous image on the new schema; downgrade/re-upgrade on a copy). Latest results: `docs/evidence/phase7/`.

### 0.3 Host rebuild (host loss or AMI refresh)
The host holds no unique data: documents are in S3, data is in RDS, and configuration is in Parameter Store.
1. Run `terraform apply -replace=aws_instance.app` (approved change), or launch from the latest DLM snapshot.
2. Wait for SSM registration, then re-run the deploy workflow with the current tag.
3. Caddy re-issues its origin certificate via DNS-01.
4. Expected time: under 1 hour.

### 0.4 Patching
- SSM Patch Manager runs `AWS-RunPatchBaseline` on Sundays at 03:00 AEST and reboots if needed. Compose services restart automatically (`restart: unless-stopped`).
- Base images (`python:3.12-slim`, `node:24-alpine`, `caddy:2`) are refreshed by rebuilding monthly or on a CVE alert from ECR scan-on-push.
- RDS minor versions update automatically in the Sunday maintenance window.

### 0.5 Alarms → SNS email
| Alarm | Action |
|---|---|
| EC2 system check failed | Auto-recover |
| EC2 instance check failed | Auto-reboot |
| CPU credit balance < 30 | Notify |
| Memory > 90% (CloudWatch agent) | Notify |
| RDS free storage < 2 GB | Notify |
| RDS CPU > 80% | Notify |
| CloudFront 5xx > 5% | Notify (us-east-1) |
| AWS Budgets 50/80/100% actual, 100% forecast of US$60 | Notify |

### 0.6 Malware verdicts
The worker resolves GuardDuty tags every few seconds. If `SCAN_ERROR` documents build up:
1. Check that the GuardDuty malware protection plan status is `ACTIVE`.
2. Check its IAM role and the KMS key policy.

A file stays quarantined and undownloadable until it receives an explicit `NO_THREATS_FOUND`.

---

> The sections below are the earlier generic baseline.


## 1. Purpose
Operational baseline for deployment, monitoring, backup, restoration, rollback and incident handling. Final commands, account identifiers, resource names and contacts must be filled in for the actual environment.

## 2. Monitoring
Use CloudWatch for:
- EC2 CPU/memory
- application logs
- API latency and error rates
- RDS connections/storage
- Redis memory
- worker/job failures
- authentication anomalies
- document scanning failures
- booking webhook failures

Review any external error-tracking service for residency and sensitive-data handling. Never emit passport data, applicant names, tokens or private document URLs.

## 3. Backups
Proposed baseline:
- PostgreSQL: automated backups and point-in-time recovery
- S3: versioning and controlled retention
- Infrastructure: Terraform in Git
- Application: GitHub
- Secrets: Secrets Manager recovery controls
- Audit logs: separate protected retention

Source brief proposes initial targets RPO 1 hour and RTO 4 hours. These are business objectives to validate through cost analysis and restoration exercises, not guaranteed recovery times.

## 4. Recovery exercises
Test:
1. RDS point-in-time restore.
2. Individual document recovery.
3. S3 version recovery.
4. Full application redeployment.
5. Secrets recovery.
6. Appointment reconciliation after outage.

A backup is not verified until restored successfully.

## 5. Deployment procedure
1. Confirm approved release and change window.
2. Verify staging checks and production backup.
3. Confirm image SHA and Terraform plan.
4. Apply approved infrastructure changes, if any.
5. Run reviewed database migration.
6. Deploy immutable image.
7. Verify health endpoints and smoke tests.
8. Inspect logs, metrics, webhook processing and queue.
9. Record release and outcome.

## 6. Rollback
- Stop promotion if smoke tests fail.
- Revert application image to last known-good immutable tag where schema-compatible.
- Do not automatically reverse database migrations.
- Prefer forward-fix for incompatible schema/data changes.
- Verify appointment and notification reconciliation.
- Record incident, cause, impact and corrective actions.

## 7. Incident response
For suspected data exposure:
1. Contain affected credentials, sessions, access paths or resources.
2. Preserve relevant logs and evidence.
3. Assess data and users affected.
4. Notify designated business/security owner.
5. Follow professionally approved legal notification and breach response procedures.
6. Rotate credentials and restore secure operation.
7. Document timeline, impact and remediation.

## 8. Environment-specific details to complete
- AWS account and region
- VPC/subnet/resource identifiers
- DNS and certificate details
- RDS backup configuration
- S3 bucket and lifecycle policy
- Secret names (never secret values)
- ECR repository and deployment role
- Health check paths
- On-call/incident contacts
- Approved RPO/RTO: **RPO 1 h / RTO 4 h (ADR-013, approved in ODR-006)**; single Region (Sydney).
- Rollback image and migration policy: **redeploy the previous immutable image tag; never auto-reverse migrations; migrations must stay backward-compatible for one release** (docs/11). Rehearsed locally in Phase 7 (`docs/evidence/phase7/rollback-drill-local.md`): the previous release ran correctly on the new schema.
