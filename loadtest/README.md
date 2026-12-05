# Load testing (HM-037)

k6 scenarios for the Phase 7 performance baseline. Synthetic data only, `*_test` databases only.

| File | Purpose |
|---|---|
| `hamz.js` | Four concurrent scenarios: public browsing (25 VUs), applicant portal (15), staff workspace (8), public enquiries (2). `SCALE=1` gives 50 VUs. |
| `thresholds.js` | **PROPOSED** targets: reads p95 < 500 ms, writes p95 < 1 s, errors < 1 %, checks > 99 %. They are awaiting owner approval. |
| `run-local.sh` | Starts the production Next.js build (:3102) and FastAPI (:8002) on `hamz_test`, seeds users with ready sessions, runs k6 in Docker, then stops everything. |

## Run locally (no cost)

```bash
loadtest/run-local.sh                               # 10-minute soak at 50 VUs
DURATION=1m SCALE=0.2 loadtest/run-local.sh         # quick smoke
SKIP_BUILD=1 WORK_DIR=/some/dir loadtest/run-local.sh  # reuse the last build, keep the results
```

Prerequisites:

- local Postgres running (`hamz-local-postgres`);
- `backend/.venv`;
- `frontend/node_modules`;
- Docker, which pulls `grafana/k6` on first use.

Ports 3102 and 8002 must be free. The script writes a throwaway session file to `WORK_DIR` with mode 600 and deletes it on exit.

Exit status 99 means a threshold was crossed.

Rate limits are switched off for local runs. All VUs share one IP, and the limits are tested separately in `backend/tests/test_phase7_rate_limiting.py`.

## Against AWS (not authorised yet)

Running against the provisioned stack needs ODR-007 approval. Run from a client outside AWS so the traffic goes through CloudFront and the WAF.

- Never point `run-local.sh` at production: it seeds data.
- `seed_loadtest.py` refuses anything but a local `*_test` database, so the pre-launch AWS run needs its own synthetic-user seeding step. That step is not built yet; agree it when the AWS run is approved. The pre-launch database holds synthetic data only (ODR-008).
- Set `BASE_URL` to the CloudFront URL.

Latest local result: `docs/evidence/phase7/load-baseline-local.md`.
