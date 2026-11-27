# Architecture Rule

Follow `docs/02-system-architecture.md` and `docs/03-network-architecture.md`.

- Preserve the modular-monolith baseline.
- Keep Next.js presentation and FastAPI business logic separated.
- PostgreSQL is the structured-data source of truth; S3 stores private file bytes.
- Redis is temporary/cache/coordination infrastructure only.
- Do not introduce microservices or replace infrastructure choices without an approved ADR.
- Inspect actual repository state before restructuring.
