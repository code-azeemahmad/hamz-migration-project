# Production Operations Runbook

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
- Approved RPO/RTO
- Rollback image and migration policy
