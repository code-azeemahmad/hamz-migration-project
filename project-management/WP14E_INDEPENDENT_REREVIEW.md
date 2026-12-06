# WP14E: independent re-review of WP14D (2026-12-06)

**Reviewer:** a separate review agent with no prior context. It was given only the WP14C findings, the WP14D commit (`7b41379`) and the code paths. It ran its own tests and probes on the disposable `hamz_test` database. `hamz_local` was not used. All data was synthetic.
**Verdict:** **READY WITH CONDITIONS.** No new High or Critical findings.
**Follow-up status:** all conditions were addressed on branch `fix/wp14d-env-and-keys` (section 3). The owner still has to accept this review. That acceptance has **not** been given.

## 1. Results by finding

| Finding | WP14C | WP14E | Basis |
|---|---|---|---|
| SEC-41: `ENVIRONMENT` fail-closed | NEW High | **PASS** | The runtime image sets `ENVIRONMENT=production`. With no parameters, the API, the worker (`--once`) and the rotation script all refuse to start (ValidationError). `deploy.sh` requires `ENVIRONMENT=production` in `api.env`, and rollback goes through `deploy.sh`. Migrations still run with only `MIGRATION_DATABASE_URL`. Local and rehearsal Compose files set `local`. Residual (Low): the setting still accepts `local`/`test`, so a hand-run `docker compose up` with a bad `api.env` is caught only by the deploy script. |
| SEC-05: key management | FAIL | **PASS WITH CONDITIONS** → conditions closed (see 3) | `MultiFernet` key ring, newest key first. Startup validation (empty, duplicate, invalid keys, reported by position only). The dev default is refused anywhere in a production ring. Every key-ring column is covered by the rotation script: MFA secrets, meeting links, and sealed job context. The script is idempotent; unreadable rows are counted and give exit code 1; output is counts only. |
| SEC-04: KMS key must be an ARN | PASS WITH CONDITIONS | **PASS** | `fullmatch` against a key ARN, including `mrk-` keys. Aliases, bare IDs and values with a trailing newline are rejected. Only the `aws` partition is accepted (fine for ap-southeast-2). |
| SEC-02: loopback base URL | PASS WITH CONDITIONS | **PASS WITH CONDITIONS** (L4) → closed | |
| SEC-01: DB-backed tests | test condition | **MET** | 332 passed, 0 skipped on `hamz_test`, so every DB-gated test ran. |
| SEC-03 | PASS | unchanged | Not touched by WP14D. |

## 2. Conditions raised

| ID | Severity | Condition |
|---|---|---|
| C1 | Medium | `with_for_update(skip_locked=True)` silently skipped locked rows, and the script still printed `OK`. Reproduced: one job held `FOR UPDATE` was left on the old key, and would have become unreadable once that key was retired (availability/integrity impact, not confidentiality). Required: make skipped rows visible or stop skipping them; add a final "nothing left on an old key" gate before an old key is retired; add tests for MFA secrets, multiple batches and locked rows. |
| C2 | Medium | The runbook §0.9 procedure and the parameter-table edits were not committed. |
| L1 | Low | Pydantic validation errors could echo part of a setting value (for example a key tail or the DB password) into startup logs. |
| L2 | Low | The dev-default and duplicate key checks compared strings, so a quoted or padded copy of the same key got through. |
| L3 | Low | Rolling back to a pre-WP14D image after `LOCAL_ENCRYPTION_KEY` is removed fails closed (an outage). It must be documented. |
| L4 | Low | `localhost.`, `127.0.0.2`, `127.1`, `0.0.0.0` and `[::ffff:127.0.0.1]` were accepted as the production base URL or allowed origins. |
| Info | — | The calendar token ciphertext columns are not written by any code yet (mock calendar). Add them to the rotation script if real Google sync ever uses the key ring. |

## 3. Follow-up (branch `fix/wp14d-env-and-keys`)

| ID | Resolution | Evidence |
|---|---|---|
| C1 | The script now takes `with_for_update()` **without** `skip_locked`, so it waits for rows the API or worker holds. After a real run, a verification dry-run pass re-reads every value. If anything is still on an older key, the script exits 1 and says to run it again. | `scripts/rotate_encryption_keys.py`; tests `test_rotation_covers_mfa_secrets_across_batches` (batch size 1) and `test_rotation_waits_for_locked_rows_instead_of_skipping_them` |
| C2 | Runbook §0.9 and the parameter table were committed with this follow-up. The runbook now asks for `OK`, `unreadable 0` and `0 value(s) still on an older key` before a key is retired. | `docs/13-production-runbook.md` §0.1, §0.9 |
| L1 | `hide_input_in_errors=True` | `test_validation_errors_do_not_echo_setting_values` |
| L2 | Keys are compared by their decoded bytes. | `test_obfuscated_dev_default_key_still_rejected`, `test_duplicate_detection_uses_decoded_key_material` |
| L3 | Runbook §0.9 "Rolling back to a release from before WP14D". | docs |
| L4 | `_is_loopback_host()` uses `ipaddress` and strips a trailing dot. It covers `*.localhost`, short IPv4 forms, IPv4-mapped IPv6 and unspecified addresses. | `test_loopback_variants_rejected_in_production` |

Checks after the follow-up: `ruff check`, `ruff format --check` and `mypy app` are clean; the full backend suite has **344 passed, 0 failed** on `hamz_test`.

The follow-up itself has not been independently re-reviewed. The changes are narrow and each has a test, but the owner may ask for a re-check.

## 4. Gate position

- From a code standpoint, the four WP14B High findings (SEC-01, SEC-02, SEC-04, SEC-05) and SEC-41 no longer block a synthetic-data deployment. They still need **owner acceptance** of this review.
- This does not change any other gate:
  - account (hamz-prod project);
  - ODR-007 provisioning;
  - Paid plan / GuardDuty;
  - DNS;
  - legal items `ADR-012` and `LBV-08`–`LBV-14`;
  - the launch gate.
