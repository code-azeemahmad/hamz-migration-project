# Deployment and CI/CD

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
