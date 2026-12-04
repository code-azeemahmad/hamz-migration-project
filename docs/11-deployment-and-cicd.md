# Deployment and CI/CD

> **Current target: ODR-008 single-environment deployment (2026-12-04, not enabled).**

## 0. ODR-008 deployment
- **One AWS environment: production.** The owner chose no AWS staging. Changes are proven locally:
  - backend and frontend test gates;
  - Playwright E2E;
  - the production rehearsal stack `deploy/docker-compose.rehearsal.yml` (production images, read-only containers, Caddy TLS, an S3 emulator).

  The first production launch is a synthetic-data acceptance run, wiped before any real data.
- **Images:**
  - `backend/Dockerfile` builds `hamz-api`, used for both api and worker. It is multi-stage, runs as non-root UID 10001, and has root-owned code.
  - `frontend/Dockerfile` builds `hamz-web` with Next.js `output: "standalone"`. It is non-root, and `NEXT_PUBLIC_SITE_URL` is a build argument.
  - `deploy/caddy/Dockerfile` builds `hamz-caddy` with the Route 53 DNS and CloudFront trusted-proxy plugins.
  - All three are built for arm64. ECR tags are immutable and the last 5 images are kept.
- **Pipeline:** `.github/workflows/deploy.yml` is manual (`workflow_dispatch`). It is inert unless `vars.HAMZ_DEPLOY_ENABLED == 'true'`, and it is bound to the protected `production` environment. Steps:
  1. Assume an OIDC role (no stored AWS keys).
  2. Build and push to ECR.
  3. Use SSM Run Command to unpack `deploy/` on the host and run `deploy/deploy.sh <tag>`.
- **`deploy/deploy.sh`** runs, in order:
  1. `fetch-params.sh`: Parameter Store `/hamz/prod/<service>/*` → `/etc/hamz/<service>.env`, mode 600. Each service gets only its own parameters.
  2. ECR login and pull.
  3. `migrate.sh`: Alembic with the migration role.
  4. `docker compose up -d`.
  5. Health check.
- **Rollback:** re-run with the previous tag. Migrations must stay backward-compatible for one release.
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
