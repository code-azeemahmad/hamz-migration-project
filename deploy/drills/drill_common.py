"""Shared helpers for the LOCAL Phase 7 recovery drills (HM-019). $0, synthetic data only.

Every database these drills create or drop must be named ``*_drill_test``; anything else is
refused. The drills talk to the local Docker Postgres (``hamz-local-postgres``) only.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
PYTHON = BACKEND / ".venv" / "bin" / "python"
CONTAINER = os.getenv("HAMZ_PG_CONTAINER", "hamz-local-postgres")
PG_SUPERUSER = "hamz_migration"  # POSTGRES_USER of the local container
ORIGIN = "http://localhost:3000"


def guard(db: str) -> None:
    if not db.endswith("_drill_test"):
        sys.exit(f"Refusing: drill databases must end in _drill_test (got {db!r}).")


def app_url(db: str) -> str:
    return f"postgresql+psycopg://hamz_app:hamz_app_local_only@localhost:5432/{db}"


def migration_url(db: str) -> str:
    return f"postgresql+psycopg://hamz_migration:hamz_migration_local_only@localhost:5432/{db}"


def run(cmd: list[str], **kw: Any) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, check=True, text=True, capture_output=True, **kw)


def psql(sql: str, db: str = "postgres") -> str:
    out = run(
        [
            "docker",
            "exec",
            "-i",
            CONTAINER,
            "psql",
            "-v",
            "ON_ERROR_STOP=1",
            "-tA",
            "-U",
            PG_SUPERUSER,
            "-d",
            db,
        ],
        input=sql,
    )
    return out.stdout.strip()


def drop_db(db: str) -> None:
    guard(db)
    psql(f"DROP DATABASE IF EXISTS {db} WITH (FORCE);")


def create_db(db: str, *, template: str | None = None, for_restore: bool = False) -> None:
    """Create a database prepared like hamz_local/hamz_test (docker/postgres/init-roles.sql).

    ``for_restore=True`` creates a BARE database (CONNECT only). A ``pg_dump`` archive carries
    its own ALTER DEFAULT PRIVILEGES and table ACLs as differences from the built-in default;
    if the target already has init-roles default privileges, every restored table is created
    with UPDATE/DELETE for hamz_app and the append-only REVOKEs are silently lost (found by
    this drill, 2026-12-05).
    """
    guard(db)
    drop_db(db)
    clause = f" TEMPLATE {template}" if template else ""
    psql(f"CREATE DATABASE {db} OWNER {PG_SUPERUSER}{clause};")
    if for_restore:
        psql(f"GRANT CONNECT ON DATABASE {db} TO hamz_app;")
        return
    psql(
        f"""
        GRANT CONNECT ON DATABASE {db} TO hamz_app;
        GRANT USAGE ON SCHEMA public TO hamz_app;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public
            GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hamz_app;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO hamz_app;
        """,
        db,
    )


def db_env(db: str, **extra: str) -> dict[str, str]:
    env = dict(os.environ)
    env.update(
        ENVIRONMENT="local",
        DATABASE_URL=app_url(db),
        MIGRATION_DATABASE_URL=migration_url(db),
        LOG_LEVEL="WARNING",
        RATE_LIMIT_ENABLED="false",
    )
    env.update(extra)
    return env


def alembic(db: str, *args: str) -> str:
    out = run([str(PYTHON), "-m", "alembic", *args], cwd=BACKEND, env=db_env(db))
    return (out.stdout + out.stderr).strip()


def current_revision(db: str) -> str:
    return psql("SELECT version_num FROM alembic_version;", db)


def table_counts(db: str) -> dict[str, int]:
    tables = psql(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;", db
    ).split()
    counts: dict[str, int] = {}
    for t in tables:
        counts[t] = int(psql(f'SELECT count(*) FROM "{t}";', db))
    return counts


@contextmanager
def timed(label: str, timings: dict[str, float]) -> Iterator[None]:
    start = time.perf_counter()
    yield
    timings[label] = round(time.perf_counter() - start, 2)
    print(f"  {label}: {timings[label]}s")


def http(
    method: str, url: str, *, headers: dict[str, str] | None = None, body: bytes | None = None
) -> tuple[int, bytes]:
    req = urllib.request.Request(url, data=body, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=15) as res:
            return res.status, res.read()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read()


def wait_ready(base: str, seconds: int = 60) -> None:
    deadline = time.time() + seconds
    while time.time() < deadline:
        try:
            if http("GET", f"{base}/api/v1/ready")[0] == 200:
                return
        except OSError:
            pass
        time.sleep(1)
    raise RuntimeError(f"API at {base} did not become ready")


PDF = b"%PDF-1.4\n1 0 obj\n<<\n/Type /Catalog\n>>\nendobj\ntrailer\n<<\n>>\n%%EOF"


def multipart(fields: dict[str, str], file_name: str, data: bytes) -> tuple[bytes, str]:
    boundary = "hamzdrillboundary"
    parts = [
        f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
        for k, v in fields.items()
    ]
    parts.append(
        (
            f'--{boundary}\r\nContent-Disposition: form-data; name="file"; '
            f'filename="{file_name}"\r\nContent-Type: application/pdf\r\n\r\n'
        ).encode()
        + data
        + b"\r\n"
    )
    parts.append(f"--{boundary}--\r\n".encode())
    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


def smoke(base: str, applicant: dict[str, str]) -> dict[str, int]:
    """Read and write through the API as a seeded applicant. Returns status per step."""
    auth = {
        "Cookie": f"hamz_session={applicant['session']}",
        "X-CSRF-Token": applicant["csrf"],
        "Origin": ORIGIN,
    }
    results: dict[str, int] = {}
    results["ready"] = http("GET", f"{base}/api/v1/ready")[0]
    results["me"] = http("GET", f"{base}/api/v1/auth/me", headers=auth)[0]
    status, body = http("GET", f"{base}/api/v1/applicant/cases", headers=auth)
    results["cases"] = status
    if status == 200 and applicant["case_id"] not in body.decode():
        results["cases"] = 599  # wrong data
    results["message"] = http(
        "POST",
        f"{base}/api/v1/applicant/cases/{applicant['case_id']}/messages",
        headers={**auth, "Content-Type": "application/json"},
        body=json.dumps({"body": "Drill smoke message"}).encode(),
    )[0]
    payload, ctype = multipart({"category": "IDENTITY"}, "drill.pdf", PDF)
    results["upload"] = http(
        "POST",
        f"{base}/api/v1/applicant/documents/upload",
        headers={**auth, "Content-Type": ctype},
        body=payload,
    )[0]
    return results


def smoke_ok(results: dict[str, int]) -> bool:
    expected = {"ready": 200, "me": 200, "cases": 200, "message": 201, "upload": 201}
    return all(results.get(k) == v for k, v in expected.items())
