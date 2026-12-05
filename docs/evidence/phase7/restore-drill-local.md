# Local backup-and-restore drill (HM-019 rehearsal)

**Result: PASS**

Written for: owner and operations reviewer. This drill was automated and run locally
with synthetic data at no cost. It rehearses the restore procedure and the checks; it is
**not** the AWS RDS point-in-time or S3 version-restore drill, which needs provisioned
infrastructure (ODR-007) and remains open (docs/13-production-runbook.md §0.2).

| Field | Value |
|---|---|
| Command | `backend/.venv/bin/python deploy/drills/backup_restore_drill.py --evidence docs/evidence/phase7/restore-drill-local.md` |
| Run at (UTC) | 2026-12-05 01:47:05 |
| Commit | `0eac91a` |
| Environment | Local Docker `postgres:16-alpine` (hamz-local-postgres), Linux x86_64 |
| Data | 40 synthetic applicants, 625 rows in 41 tables, 40 document files |
| Backup | `pg_dump -Fc`, 184,083 bytes, sha256 `813b9fdfe4b13214...` |
| Backup taken (UTC) | 01:47:14 |
| Schema revision | source `0013_request_rate_limits` -> restored `0013_request_rate_limits` (head `0013_request_rate_limits`) |
| Recovery time (loss -> verified) | **7.18s** (ADR-013 RTO 4 h) |
| RPO | Logical dump = point of last dump. Production RPO relies on RDS PITR (~5 min); not measurable locally |

## Timings

| Step | Seconds |
|---|---|
| prepare source (migrate + seed) | 5.77 |
| pg_dump -Fc | 0.19 |
| create target + pg_restore | 1.17 |
| verification | 6.01 |

## Checks

| Check | Result |
|---|---|
| schema revision preserved | PASS |
| row counts identical | PASS |
| document checksums verified | PASS |
| least-privilege grants restored | PASS |
| API read/write smoke on restored DB | PASS |
| recovery within RTO 4 h | PASS |
| grant: app can read/write applicants | PASS |
| grant: audit_logs append-only (no UPDATE) | PASS |
| grant: audit_logs append-only (no DELETE) | PASS |
| grant: document_access_logs append-only | PASS |
| grant: consent_records append-only | PASS |
| grant: rate_limit_events no UPDATE | PASS |

Post-restore API smoke: `{'ready': 200, 'me': 200, 'cases': 200, 'message': 201, 'upload': 201}`

## Exclusions

- Local disk vault, not S3: S3 non-current-version restore is not exercised.
- No RDS: point-in-time recovery, snapshot restore time and RDS parameter groups are not
  exercised. Timings here are far below what an RDS restore takes (typically 10-30 min).
- Single host: no network or cross-AZ effects.
