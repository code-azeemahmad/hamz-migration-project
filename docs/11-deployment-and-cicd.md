# Deployment and CI/CD

> **Current target: ODR-008 single-environment deployment (2026-12-04, not enabled). Registry and pipelines updated for GHCR on 2026-12-06 (proposed `ODR-011`).**

## 0. ODR-008 deployment
- **One AWS environment: production.** The owner chose no AWS staging. Changes are proven locally:
  - backend and frontend test gates;
  - Playwright E2E;
  - the production rehearsal stack `deploy/docker-compose.rehearsal.yml` (production images, read-only containers, Caddy TLS, an S3 emulator).

  The first production launch is a synthetic-data acceptance run, wiped before any real data.
- **Registry: private GitHub Container Registry (GHCR)** (owner directive 2026-12-06, proposed as `ODR-011`; replaces ECR from `ODR-008`).
- **Images**, all built in GitHub Actions on native arm64 runners and never on the host:
  - `backend/Dockerfile` builds `hamz-api`. It is published a second time as `hamz-worker` so each running service traces to its own package. It is multi-stage, runs as non-root UID 10001 and has root-owned code.
  - `frontend/Dockerfile` builds `hamz-web` (Next.js standalone, non-root). `NEXT_PUBLIC_SITE_URL` is a build argument taken from the repository variable `HAMZ_SITE_URL`.
  - `deploy/caddy/Dockerfile` builds `hamz-caddy` with the Route 53 DNS and CloudFront trusted-proxy plugins.
  - Tags are `sha-<full commit>` only. Production references images **by digest**; `latest` is never used.
- **Pipeline 1, validation** (`.github/workflows/ci.yml`, on pull requests and `main`):
  - backend: Ruff lint and format check, mypy, pip-audit, Alembic + pytest on a disposable `hamz_test` service database;
  - frontend: tsc, ESLint, Vitest, `next build`, npm audit;
  - Playwright E2E;
  - Gitleaks, Semgrep, Trivy filesystem scan;
  - Terraform fmt/validate offline;
  - Docker build of all images, shellcheck of `deploy/`.

  Every action is pinned to a commit SHA (`SEC-38`). Nothing runs against `hamz_local`.
- **Pipeline 2, release** (`.github/workflows/release.yml`, on every push to `main`): for each image it:
  1. builds;
  2. runs a Trivy scan that **blocks publishing** on fixable HIGH/CRITICAL findings;
  3. pushes to GHCR with an SBOM and SLSA provenance;
  4. creates a GitHub build-provenance attestation;
  5. fails if the package is public.

  It writes `release-manifest.json` (commit → digests) as an artifact and to the run summary. It authenticates only with the workflow `GITHUB_TOKEN` (`packages: write`).
- **Pipeline 3, deploy** (`.github/workflows/deploy.yml`, manual): inert unless `vars.HAMZ_DEPLOY_ENABLED == 'true'`, bound to the protected `production` environment (required reviewers), AWS access through a short-lived OIDC role. Actions:
  - `deploy`: checks the commit is on `main`, resolves digests, verifies attestations, then runs `deploy/deploy.sh` through SSM Run Command.
  - `rollback`: runs `deploy/rollback.sh last-good|previous`.

  The steps are in `docs/13-production-runbook.md` §0.8.
- **OIDC deploy role** (`infra/terraform/modules/deployment`): may only `ssm:SendCommand` to the one host with `AWS-RunShellScript`, and read the result. It has no registry, S3, KMS or IAM rights.
  - **Residual risk:** `AWS-RunShellScript` runs as root, so the GitHub `production` environment approval is the control. Keep required reviewers on, and do not allow self-review where the plan supports that.
- **Host pull credential:** the deploy job's own short-lived `GITHUB_TOKEN`, handed over in SSM SecureString `/hamz/prod/ghcr/READ_TOKEN` and deleted when the job ends. No long-lived registry token (runbook §0.7).
- **Required GitHub configuration** (owner, at go-live):
  - environment `production` with required reviewers;
  - variables `HAMZ_DEPLOY_ENABLED`, `HAMZ_DEPLOY_ROLE_ARN`, `HAMZ_INSTANCE_ID`, `HAMZ_SITE_URL`;
  - packages `hamz-*` set to **private** (check after the first release run);
  - branch protection on `main` (pull request + passing CI).
- **Production containers** (`deploy/docker-compose.prod.yml`) are read-only with tmpfs, `no-new-privileges` and all capabilities dropped. They log through the `awslogs` driver to `/hamz/prod/app`. Memory limits total about 1.5 GB of the 2 GB host.
- **CI:** the existing `.github/workflows/ci.yml` quality gates still apply before any deploy.

---

> The sections below describe the earlier two-environment target, kept as the growth path.


## 1. Environments
Maintain staging and production. Never deploy untested changes directly to production. Separate credentials, data and cloud resources.

## 2. Proposed pipeline
Developer commit → pull request → GitHub Actions:
- lint
- type check
- unit tests
- integration tests
- dependency scan
- secret scan
- SAST
- Docker build
- container scan
→ ECR → staging deploy → smoke tests → production approval → production deploy → health checks and monitoring.

## 3. Initial deployment model
- GitHub Actions builds immutable Docker images.
- Push images to Amazon ECR.
- GitHub authenticates to AWS using OIDC.
- Deployment runs through AWS Systems Manager.
- EC2 pulls approved image versions.
- Docker Compose updates services.
- Health checks verify deployment.
- Tag images with commit SHA; do not rely only on `latest`.

## 4. Containers
Separate Next.js, FastAPI, Nginx, worker/scheduler and Redis responsibilities. Use distinct dev/staging/prod Compose configuration where appropriate. PostgreSQL is managed RDS in production; documents are stored in S3.

Production hardening:
- non-root users
- read-only filesystem where practical
- drop unnecessary capabilities
- CPU/memory limits
- health checks
- internal networks
- pinned base images
- image scanning
- no privileged containers
- secrets injected securely at runtime

## 5. Infrastructure as Code
Terraform is the recommended reproducible infrastructure definition. AWS CLI remains useful for administration and troubleshooting. Review Terraform changes before apply; production apply requires approval.

## 6. Database migrations
1. Verify a recent backup.
2. Deploy backward-compatible schema changes where possible.
3. Run migration exactly once.
4. Deploy application.
5. Run smoke tests.
6. Monitor errors and data integrity.
7. Maintain a rollback/forward-fix plan.

Do not assume application rollback reverses schema changes safely.

## 7. CI/CD security
- Protected production branch
- Required reviews/checks
- GitHub OIDC, not long-lived AWS keys
- Least-privilege deployment role
- Dependency, secret and image scanning
- Restricted GitHub Actions permissions
- Pinned action versions
- Production approval gate

## 8. Deployment strategy
Initial recommendation: EC2 + Docker Compose for simplicity and cost control. Keep service boundaries portable so ECS can be considered later. A single EC2 instance is not high availability.

## 9. Release checklist
See `13-production-runbook.md` for preflight, deployment, verification, rollback and incident response.
