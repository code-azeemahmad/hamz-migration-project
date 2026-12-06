# WP14C Independent Security Review: SEC-01 to SEC-05

- **Reviewer:** an independent review agent with no prior work on this code, given only the findings and the code paths.
- **Commissioned by:** owner directive (AWS transition, 2026-12-06): "review first, no AWS spend".
- **Date:** 2026-12-06
- **Commit reviewed:** `0c77663031673224ebbccfb5ec4946063fc3addd`
- **Method:** read-only review of code, tests and infrastructure. The register's "remediated" claims were checked in the code, not taken on trust.
- **Status:** RECORDED. **Not accepted by the owner.** The production security gate stays **closed**.

## Overall verdict: NOT READY

| Finding | Verdict |
|---|---|
| SEC-01 Raw auth tokens in background-job payloads | PASS WITH CONDITIONS |
| SEC-02 Broken verification and password-reset URLs | PASS WITH CONDITIONS |
| SEC-03 Open redirect after login | PASS |
| SEC-04 Document encryption at rest | PASS WITH CONDITIONS |
| SEC-05 Encryption-key management (includes DEF-WP11-03) | **FAIL** |
| NEW-01 Production security settings silently off when `ENVIRONMENT` is missing | **High, open** |

**Minimum steps before the gate can be offered to the owner:**
1. Fix NEW-01: `ENVIRONMENT` must fail closed, and the list of required parameters must be documented.
2. Fix SEC-05: `MultiFernet` or a KMS envelope, with a rotation path and key validation at startup. The alternative is the owner's explicit, written risk acceptance.
3. Run the full backend suite on `hamz_test`, including the 3 database-backed SEC-01 tests and the 5 GuardDuty lifecycle tests, and record the counts.
4. Close the SEC-04 conditions: validate that `S3_KMS_KEY_ID` is an ARN, and at provisioning verify that GuardDuty works with the bucket policy.

## Tests run

The local Postgres container was stopped. The reviewer did not start it, because that server also holds `hamz_local`. Only tests that need no database were run.

```
cd backend
unset MIGRATION_DATABASE_URL
DATABASE_URL=postgresql+psycopg://hamz_app:***@localhost:5432/hamz_test \
  .venv/bin/pytest -q -rs -p no:cacheprovider tests/test_wp14b_security_remediation.py tests/test_aws_lean_adapters.py
```

**Result: 34 passed, 0 failed, 8 skipped (database-backed).** Skipped:
- `test_verification_token_never_stored_in_plaintext_and_link_is_correct`
- `test_reset_token_scrubbed_after_dead_letter`
- `test_migration_0010_scrubs_legacy_plaintext_payloads`
- 5 GuardDuty lifecycle tests

`cd frontend && npx vitest run tests/safe-redirect.test.ts`: **25 passed.** In addition, 21 redirect-bypass inputs were tried by hand against a copy of `getSafeRedirectPath`.

**The full backend suite was not run in this review.**

## SEC-01: Raw auth tokens in outbox payloads. PASS WITH CONDITIONS

**Evidence**
- Tokens: `secrets.token_urlsafe(32)`, stored as a SHA-256 hash (`security/tokens.py:6-13`, `security/auth_tokens.py:58-64, 110-116`).
  - Single use and expiry are enforced (`auth_tokens.py:173-196`).
  - A password reset consumes the other open reset tokens and revokes sessions (`:154-170`).
- Sealing (`notification_service.py:25, 50-63, 145-168`): `verification_url`, `reset_url` and `join_url` are Fernet-encrypted into `sealed_context`. The duplicate plaintext `context` is gone.
- Unsealing happens in memory at send time (`jobs/worker.py:103-107`). The data is scrubbed on SENT and DEAD_LETTER (`:126`, `:168`, `notification_service.py:80-95`).
- Migration `0010` scrubs legacy rows. Its downgrade is a deliberate no-op.
- No API returns `payload_json` or the raw token.
- Logs, audit records and SES errors are redacted.
- Production requires the SES provider (`core/config.py:196-200`).

**Key in use:** `LocalFernetEncryptor` with `Settings.local_encryption_key`, delivered through Parameter Store, the `/etc/hamz/api.env` file and the container environment. This is not KMS envelope encryption.

**Residual risks**
- Queued jobs hold ciphertext until they are processed. There is no retention purge for `background_jobs`.
- The 422 handler echoes `input` back to the client (Low).
- Tokens remain in the browser URL and history (Low).
- One Fernet key protects MFA secrets, meeting URLs and the outbox, and is also the parent of the rate-limit HMAC key.

**Conditions**
- (a) Run the database-backed SEC-01 tests on `hamz_test`.
- (b) Fix NEW-01.
- (c) Use a unique production key, held only as an SSM SecureString.
- (d) The owner accepts "Fernet key in env" as an interim measure in place of KMS.

## SEC-02: Verification and reset URLs. PASS WITH CONDITIONS

**Evidence**
- `core/urls.py:12-31` builds every link from `public_base_url` and a fixed route map.
- `config.py:37-43, 148-157, 181-182`: the URL must be an absolute origin, and `https` in staging and production.
- `templates.py:90-96` rejects plain-HTTP links in deployed environments.
- Every linked route exists in `frontend/app`.

**Tests:** 6 relevant tests ran and passed.

**Residual risks**
- `https://localhost` passes the check.
- The URL is not cross-checked against `allowed_origins` or `NEXT_PUBLIC_SITE_URL`.
- `PUBLIC_BASE_URL` is missing from runbook §0.1.

**Conditions**
- Fix NEW-01.
- Document `PUBLIC_BASE_URL`.
- Optional: reject loopback hosts.

## SEC-03: Open redirect after login. PASS

**Evidence**
- `frontend/lib/utilities/safe-redirect.ts:10-42` requires all of:
  - a single leading `/`;
  - no `\` and no control characters;
  - at most 2048 characters;
  - a same-origin resolution;
  - a normalised, resolved path under `/portal`, `/admin` or `/book-consultation`.
- Both redirect sinks use it (`components/auth/login-form.tsx:30,58`). The backend and BFF have no redirects.

**Bypass attempts:** all rejected, including `//evil.com`, `/\evil.com`, encoded and dot-segment variants, userinfo `@`, tab and newline, and full-width characters.

**Residual risk:** query strings under the allow-listed paths are passed through. This is safe only while no portal code navigates to a query value.

## SEC-04: Document encryption at rest. PASS WITH CONDITIONS

**Evidence**
- Local storage is plaintext and is barred in deployed environments (`config.py:209-218`, which requires S3, a KMS key, GuardDuty and Sydney).
- `storage/s3.py:47-99`:
  - SSE-KMS with the configured key on `put_object` and `copy_object`;
  - strict object keys;
  - no presigned URLs.
- If no key is configured, no SSE header is sent. Only the settings validator and the bucket policy prevent that.
- Terraform:
  - customer-managed KMS key with rotation;
  - Block Public Access;
  - versioning;
  - default SSE-KMS;
  - TLS-only access;
  - a strict `DenyWrongKmsKey` rule that refuses any put without this key's ARN.

**Tests:** 5 relevant tests ran and passed (moto). The 5 lifecycle tests were skipped.

**Residual risks**
1. Everything depends on `ENVIRONMENT` (NEW-01).
2. A KMS alias in `S3_KMS_KEY_ID` makes every upload fail. This fails closed, but the format is not validated.
3. The GuardDuty validation-object write probably carries no KMS header, so the bucket policy may deny it and the plan would never validate. This fails closed.
4. Server-side encryption only. This is expected.

**Conditions**
- Fix NEW-01.
- Validate that the KMS key ID is an ARN.
- Verify GuardDuty plan validation and an end-to-end upload at provisioning.

## SEC-05: Encryption-key management. FAIL

**Evidence**
- One static `Fernet` key (`security/encryption.py:16-40`): not `MultiFernet`, no key version, no KMS envelope.
- The same key covers MFA TOTP secrets (`security/mfa.py:48`), meeting URLs and outbox sealing, and it is the parent of the rate-limit HMAC key.
- **Rotation is impossible without data loss:** there is no re-encryption path.
- The key is not validated at startup. It is loaded lazily, so a bad key surfaces as a 500 on first use.
- It is a plain `str`, not `SecretStr`.
- It is visible through `docker inspect` on the host.
- It is not baked into images, and no real key is committed.
- The dev default is rejected only when `ENVIRONMENT` is staging or production.
- `LOCAL_ENCRYPTION_KEY` is not listed in runbook §0.1.

**Required before production, one of:**
- (a) `MultiFernet` with versioned keys, a re-encryption job and startup validation, or a KMS envelope encryptor;
- (b) explicit owner risk acceptance of a single static key, with a compromise procedure (force MFA re-enrolment, cancel queued jobs).

**In both cases:** rename or alias the key so its name does not say "local", document it as a required SecureString, validate it at startup, and make it `SecretStr`.

## NEW-01 (High): production checks switch off when `ENVIRONMENT` is missing

**The problem**
- `core/config.py:23` defaults `environment` to `"local"`. Every production check (`:179-224`) runs only for staging or production. These checks cover:
  - https URLs;
  - rejection of the dev Fernet key;
  - `cookie_secure`;
  - S3 + KMS storage;
  - SES;
  - docs off;
  - sweep endpoints off;
  - rate limits on.
- Nothing in the deployment path forces `ENVIRONMENT=production`: not the Dockerfile, not the prod Compose file, not `fetch-params.sh`/`deploy.sh`, and not runbook §0.1.

**Fix (fail closed)**
- Set `ENV ENVIRONMENT=production` in the runtime image, or make the variable required.
- Have `deploy.sh` check `/etc/hamz/api.env`.
- Document every required parameter: `ENVIRONMENT`, `PUBLIC_BASE_URL`, `LOCAL_ENCRYPTION_KEY`, `COOKIE_SECURE`, `STORAGE_BACKEND`, `S3_DOCUMENT_BUCKET`, `S3_KMS_KEY_ID`, `SCANNER_MODE`, `EMAIL_PROVIDER_MODE`, `SES_CONFIGURATION_SET`.
- Add a test.

## Follow-up taken in the AWS-01 to AWS-06 preparation (same day, not yet reviewed)

- `deploy/deploy.sh` now refuses to deploy unless `/etc/hamz/api.env` sets `ENVIRONMENT=production`. This is defence in depth for NEW-01; the application-level fix is still required.
- The Terraform `DenyWrongKmsKey` bucket statement now excludes the GuardDuty validation object (SEC-04 residual risk 3).
- Runbook §0.1 now lists the required parameters.

Application code changes for NEW-01 and SEC-05 have **not** been made. They need owner authorisation as a remediation work package (proposed: WP14D).
