# HAMZ Migration Backend (Local Engineering Foundation — WP8)

Local-only FastAPI + SQLAlchemy 2.x + Alembic + PostgreSQL foundation authorized under `ODR-004` (Option B).
- **No AWS resources, no real PII, no live Google OAuth credentials, and no Microsoft dependencies.**
- **Automated deletion remains disabled (`ADR-012` OPEN).**

## Local Setup (with `uv`)
```bash
cd backend
uv venv .venv
uv pip install --python .venv/bin/python -e ".[dev]"
```

## Run Checks
```bash
.venv/bin/ruff check .
.venv/bin/mypy app
.venv/bin/pytest
```
