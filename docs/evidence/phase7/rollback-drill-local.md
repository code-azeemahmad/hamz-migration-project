# Local deployment-rollback drill (HM-019 rehearsal)

**Result: PASS**

Written for: owner and operations reviewer. Automated, local, synthetic data, $0.
Uses real container images of two releases. It is **not** the AWS rollback drill
(deploy workflow, ECR tags, SSM), which remains open until infrastructure exists.

| Field | Value |
|---|---|
| Command | `backend/.venv/bin/python deploy/drills/rollback_drill.py --evidence docs/evidence/phase7/rollback-drill-local.md` |
| Run at (UTC) | 2026-12-05 01:47:24 |
| Drill script commit | `0eac91a` |
| Release N-1 | `9f828f3 (latest migration file 0012_document_version_file_meta.py)` |
| Release N | `0eac91a (latest migration file 0013_request_rate_limits.py)` |
| Environment | Local Docker, Linux x86_64 |

## Schema revisions

| Point | alembic_version |
|---|---|
| P1 after N-1 migrate | `0012_document_version_file_meta` |
| P2 after N migrate | `0013_request_rate_limits` |
| P4 copy after downgrade | `0012_document_version_file_meta` |
| P4 copy after re-upgrade | `0013_request_rate_limits` |

## Phases

| Phase | Smoke (ready, me, cases, message, upload) | Result |
|---|---|---|
| P1 N-1 on N-1 schema | `{'ready': 200, 'me': 200, 'cases': 200, 'message': 201, 'upload': 201}` | PASS |
| P2 N on N schema | `{'ready': 200, 'me': 200, 'cases': 200, 'message': 201, 'upload': 201}` | PASS |
| P3 N-1 on N schema (app rollback) | `{'ready': 200, 'me': 200, 'cases': 200, 'message': 201, 'upload': 201}` | PASS |
| P4 N-1 on downgraded copy | `{'ready': 200, 'me': 200, 'cases': 200, 'message': 201, 'upload': 201}` | PASS |

## Checks

| Check | Result |
|---|---|
| P1 N-1 on N-1 schema | PASS |
| P2 N on N schema | PASS |
| P3 N-1 on N schema (app rollback) | PASS |
| P4 N-1 on downgraded copy | PASS |
| N added a migration (forward step exercised) | PASS |
| downgrade reached N-1 head | PASS |
| re-upgrade reached N head | PASS |

## Timings

| Step | Seconds |
|---|---|
| docker build hamz-api:drill-prev (9f828f3) | 82.15 |
| docker build hamz-api:drill-new (0eac91a) | 140.96 |
| P1 migrate with N-1 | 2.02 |
| P1 N-1 smoke | 2.55 |
| P2 migrate with N (forward) | 1.09 |
| P2 N smoke | 2.56 |
| P3 N-1 smoke on N schema | 2.6 |
| P3 app rollback total | 2.6 |
| P4 downgrade copy to N-1 head | 1.31 |
| P4 N-1 smoke on downgraded copy | 2.5 |
| P4 re-upgrade copy | 1.25 |

## Exclusions

- Only the API image is exercised; the web image has no schema coupling and is rolled
  back by redeploying its previous tag in the same way.
- No ECR, SSM or CloudFront: the production deploy workflow itself is not exercised.
