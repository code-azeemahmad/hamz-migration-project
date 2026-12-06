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
5. Set the remaining **required** API parameters under `/hamz/prod/api/` (WP14C, 2026-12-06). The application's production safety checks run **only** when `ENVIRONMENT=production`, so a missing value would silently start it with local defaults (`NEW-01`). `deploy/deploy.sh` refuses to deploy without `ENVIRONMENT=production`.

   | Parameter | Type | Value |
   |---|---|---|
   | `ENVIRONMENT` | String | `production` |
   | `PUBLIC_BASE_URL` | String | public `https://` site origin, no path (email links) |
   | `ENCRYPTION_KEYS` | **SecureString** | Fernet key ring, newest first, comma-separated. At go-live, one key generated for production with `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"` on a trusted machine, never the dev default. Validated at startup. Rotation: §0.9 (WP14D, SEC-05) |
   | `COOKIE_SECURE` | String | `true` |
   | `STORAGE_BACKEND` | String | `s3` |
   | `S3_DOCUMENT_BUCKET` | String | Terraform output `documents_bucket` |
   | `S3_KMS_KEY_ID` | String | Terraform output `kms_key_arn`. Must be the full key **ARN**; the API refuses to start with an alias or a key ID |
   | `SCANNER_MODE` | String | `guardduty_s3` |
   | `EMAIL_PROVIDER_MODE` | String | `ses` |
   | `SES_CONFIGURATION_SET` | String | Terraform output `ses_configuration_set` |
   | `EMAIL_SENDER` | String | From address on the SES-verified domain, e.g. `HAMZ Migration <no-reply@<domain_name>>`. The default (`hamzmigration.com`) only works if that domain is verified |
   | `AWS_REGION` | String | `ap-southeast-2` |

   Web (`/hamz/prod/web/`): `NEXT_PUBLIC_SITE_URL` and `BFF_ALLOWED_ORIGINS` (public origin). Caddy (`/hamz/prod/caddy/`): `ORIGIN_HOST` and `ORIGIN_VERIFY_SECRET` (both from Terraform), `ACME_EMAIL`. The migrate service also needs `ENVIRONMENT=production`.
6. Put each value in with `aws ssm put-parameter --type SecureString --key-id <kms_key_arn> --name ... --value file://<file>` from a Session Manager shell, or from an operator machine where shell history is off. Never put values on a command line that is logged.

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
2. Wait for SSM registration, then re-run the deploy workflow (`action=deploy`) with the release SHA recorded in `/opt/hamz/state/current.env`, or in the last successful deploy run summary if the host was lost.
3. Caddy re-issues its origin certificate via DNS-01.
4. Expected time: under 1 hour.

### 0.4 Patching
- SSM Patch Manager runs `AWS-RunPatchBaseline` on Sundays at 03:00 AEST and reboots if needed. Compose services restart automatically (`restart: unless-stopped`).
- Base images (`python:3.12-slim`, `node:24-alpine`, `caddy:2`) are refreshed by rebuilding monthly, or when a CVE alert appears. `release.yml` runs a Trivy scan on every build and refuses to publish an image with fixable HIGH/CRITICAL findings. Re-run `release-images` on `main` to rebuild with fresh base images.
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

### 0.7 GHCR pull credential (private images)
The host pulls private images from `ghcr.io`. **No long-lived registry token exists** (decided 2026-12-06, replacing the earlier personal-access-token design, B8).
1. **Hand-over.** Each `deploy-production` run (deploy or rollback) writes its own `GITHUB_TOKEN` (`packages: read`) to `/hamz/prod/ghcr/READ_TOKEN`. That token is valid only while the job runs. It is a SecureString encrypted with the application KMS key, and the account name goes in `/hamz/prod/ghcr/USERNAME`. The deploy role may write and delete only `/hamz/prod/ghcr/*`.
2. **Use.** `deploy.sh` writes the token to a temporary Docker config under `/run`, pulls the images by digest, then logs out and deletes the config.
3. **Removal.** The job's last step deletes the parameter, even when the deploy fails. If a run is cancelled before that step, the leftover token is already expired. The next run overwrites it.
4. **Manual pulls** (rare; for example after pruning images and with GitHub Actions unavailable): the owner may create a classic token with only `read:packages`, put it in `/hamz/prod/ghcr/READ_TOKEN` as in §0.1 step 6, run `rollback.sh last-good`, then delete the parameter and revoke the token.
5. **Packages must stay private.** `release-images` fails if a package is public. The images contain no secrets.

### 0.8 Deploy and roll back (by image digest)
- **Release.** Every merge to `main` runs `release-images`. It publishes `hamz-web`, `hamz-api`, `hamz-worker` and `hamz-caddy` to private GHCR as `sha-<commit>`, with SBOM, provenance and a GitHub attestation. The digests are in the run's `release-manifest` artifact.
- **Deploy.** Start `deploy-production` with `action=deploy` and the full commit SHA. A reviewer approves the `production` environment. The workflow then:
  1. checks the commit is on `main`;
  2. resolves each digest and verifies its attestation;
  3. sends `deploy/` plus `release.env` to the host through SSM Run Command.

  `deploy.sh` then:
  1. validates the release file;
  2. refreshes the env files and checks `ENVIRONMENT=production`;
  3. checks disk and Docker;
  4. pulls by digest;
  5. checks DB connectivity with the migration role;
  6. migrates with `hamz_migration`;
  7. restarts;
  8. waits for api and web to be healthy and worker and caddy to be running (no restarts);
  9. checks API readiness;
  10. runs an HTTPS smoke test through Caddy and confirms a direct request without the origin header gets `403`;
  11. records the release in `/opt/hamz/state/current.env` (the previous one moves to `previous.env`) and appends to `/opt/hamz/state/deployments.log`.
- **Roll back.** Start `deploy-production` with `action=rollback`:
  - **`last-good`**: after a **failed** deploy. Returns to the release that last passed all checks.
  - **`previous`**: to undo a **successful** deploy.

  Images return by digest. **Migrations are never downgraded.** Every release must follow expand/contract, so N-1 code runs on the N schema (rehearsed by `deploy/drills/rollback_drill.py`). If a destructive migration made that impossible, the choice is forward-fix or RDS point-in-time restore. That is an incident decision for the owner and is never automatic. Every rollback is logged in `deployments.log` and in the workflow run.
- **Database before risky migrations:** take a manual RDS snapshot first (§3).

### 0.9 Encryption key rotation (application key ring, WP14D)
`ENCRYPTION_KEYS` protects three things: MFA (TOTP) secrets, video meeting links, and the sealed links in queued emails. New data is encrypted with the **first** key; any key in the list can decrypt. Rotate yearly, when someone with access to the key leaves, or at once if the key may be exposed.

1. **Add.** Generate a new key and put it **first**: `ENCRYPTION_KEYS=<new>,<old>`, by overwriting the SecureString. Deploy (or run `rollback.sh last-good` to reload the same release with the new parameters). Both keys now decrypt; new data uses the new key.
2. **Re-encrypt.** From a Session Manager shell on the host:

   ```
   sudo -i
   set -a; . /opt/hamz/state/current.env; set +a        # image digests of the running release
   /opt/hamz/deploy/fetch-params.sh                       # env files with the new key ring
   docker compose -f /opt/hamz/deploy/docker-compose.prod.yml run --rm api python scripts/rotate_encryption_keys.py --dry-run
   docker compose -f /opt/hamz/deploy/docker-compose.prod.yml run --rm api python scripts/rotate_encryption_keys.py
   ```

   The script prints counts only. After a real run it re-reads everything (a verification pass). It must finish with `OK`, `unreadable 0` and `0 value(s) still on an older key`. If values were written during the run, it exits 1 and asks you to run it again.
   - If anything is unreadable, **stop**: do not remove the old key. Investigate first.
   - Running it again is safe.
3. **Retire.** Set `ENCRYPTION_KEYS=<new>` and deploy again. Record the date in the change log.
4. **If a key is compromised:** rotate as above at once. Also:
   - treat MFA secrets as exposed and make staff and applicants re-enrol MFA;
   - cancel and re-send queued emails that carry links;
   - follow §7 (incident response).

Rotating also resets the 24-hour rate-limit windows, because the rate-limit HMAC is derived from the newest key. This is harmless.

`LOCAL_ENCRYPTION_KEY` (a single key) is still read if `ENCRYPTION_KEYS` is unset, so older settings keep working. Use `ENCRYPTION_KEYS` in production.

**Rolling back to a release from before WP14D.** Images built before WP14D read only `LOCAL_ENCRYPTION_KEY` and ignore `ENCRYPTION_KEYS`. If that parameter is missing, they fall back to the development default key and then refuse to start. Before such a rollback, while `ENCRYPTION_KEYS` exists:
- keep `LOCAL_ENCRYPTION_KEY` set to the **current first key** of `ENCRYPTION_KEYS`;
- update it every time step 1 changes the first key;
- do not roll back across a rotation that has not finished, because an old image holds only one key and cannot read data encrypted with the other (WP14E L3).

### 0.10 Staff accounts: first admin and consultants (HM-039)
There is no staff sign-up and no admin screen for creating staff. Create the first super admin and each consultant with `scripts/bootstrap_staff.py`, from a Session Manager shell on the host (or SSM Run Command with the same lines):

```
sudo -i
set -a; . /opt/hamz/state/current.env; set +a
/opt/hamz/deploy/fetch-params.sh
docker compose -f /opt/hamz/deploy/docker-compose.prod.yml run --rm api \
  python scripts/bootstrap_staff.py --email person@example.com --name "Full Name" \
  --role super_admin --role consultant
```

- `--role` can be repeated. The roles are `super_admin`, `consultant`, `operations_staff` and `document_manager`. Roles are added and never removed. An email that belongs to an applicant account is refused.
- The account starts with a random password that nobody knows. The worker emails a **set-password link** (the password-reset email). The link expires after `AUTH_TOKEN_TTL_MINUTES` (30). Running the script again sends a fresh link and changes nothing else.
- While SES is in the sandbox, the recipient address must be verified in SES first (SES console → Identities).
- **First sign-in:** after the password, the login page shows **Set Up Two-Factor Authentication**. The person adds the setup key to an authenticator app, confirms a code and saves the 8 recovery codes. Staff MFA is mandatory.
- Output is the user id, a masked email and the roles. No password, token, link or MFA secret is printed. An audit record `STAFF_ACCOUNT_BOOTSTRAPPED` is written.
- **Lost authenticator:** the person signs in with a recovery code. If the codes are also gone, an operator removes the user's `user_mfa_methods` rows (an audited, owner-approved database change), and the next sign-in offers enrolment again.

A session that has passed only the password step can enrol an authenticator **only while the account has none**. Replacing an existing one needs an MFA-verified session (HM-039 fix; before it, a password alone could replace the authenticator).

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
