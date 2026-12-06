# Memory sizing check for t4g.small: local production rehearsal

- **Date:** 2026-12-06
- **Commit:** `0c77663` plus uncommitted AWS-06 deploy changes. The application code is unchanged.
- **Stack:** `deploy/docker-compose.rehearsal.yml`. It uses production image shapes, read-only containers, Caddy TLS, a moto S3 emulator and its own Postgres. All data is synthetic.
- **Host:** developer workstation (x86_64, WSL2). This is **not** the arm64 EC2 host, so the numbers are indicative and must be re-checked on AWS with the CloudWatch agent's `mem_used_percent` alarm (90%).
- **Functional check:** `deploy/rehearsal-verify.sh` reported REHEARSAL OK: HTTPS 200, API not published, read-only UID 10001, upload → quarantine → verdict → worker promotion to clean.

## Load
k6 (`grafana/k6`), 40 virtual users for 2 minutes, public pages through Caddy (`/`, `/book-consultation`, `/login`, `/contact`, `/register`).

**Result:** 16,080 requests, 0 failed. Average 200 ms, p95 363 ms.

## Memory (MiB, from `docker stats`, sampled every ~3 s)

| Container | Idle | Peak under load | Production limit |
|---|---|---|---|
| caddy | 16 | 42 | 128m |
| web | 51 | 224 | 512m |
| api | 80 | 81 | 512m |
| worker | 91 | 91 | 320m |
| **app total** | 237 | **438** | 1,472 |
| postgres, s3 (rehearsal only; RDS and S3 in AWS) | 152 | 162 | n/a |

## Assessment
- **t4g.small (2 GiB) is sufficient for the expected launch load.**
  - The application containers peaked at about 0.44 GiB under load. That leaves about 1 GiB for Amazon Linux, Docker, the SSM agent and the CloudWatch agent, even with every container at its peak.
  - Each container stayed well under its Compose `mem_limit`.
- **Not measured:**
  - production `WEB_CONCURRENCY=2` on the API (roughly +80 MiB);
  - concurrent 25 MiB uploads, which the BFF buffers in memory (`web` is capped at 512 MiB);
  - arm64 images.
- **No upgrade to t4g.medium is proposed.** It stays the documented first growth step. Its price difference is to be taken from the AWS Price List API, not estimated here (`docs/14`). The trigger is the `host-memory-high` alarm firing during the synthetic acceptance run (AWS-09).
