"""LOCAL backup-and-restore drill (HM-019 rehearsal). $0, synthetic data only.

Rehearses the logical-backup path end to end on the local Docker Postgres:

  1. build a source database at schema head and fill it with synthetic applicants, cases,
     messages and uploaded documents (files in a throwaway local vault);
  2. take a ``pg_dump -Fc`` backup (the format used for pre-migration safety copies);
  3. destroy the source database (simulated loss);
  4. restore into a new database and point the application at it;
  5. verify: schema revision, per-table row counts, least-privilege grants (append-only
     audit_logs, insert/delete-only rate_limit_events), every document file's SHA-256 against
     ``document_versions.checksum``, and a read/write smoke test through the API;
  6. record timings against ADR-013 (RPO 1 h / RTO 4 h) in the evidence file.

This is NOT the AWS drill. RDS point-in-time recovery and S3 non-current-version restore
need provisioned infrastructure (ODR-007) and follow docs/13-production-runbook.md §0.2.

    backend/.venv/bin/python deploy/drills/backup_restore_drill.py \
        --evidence docs/evidence/phase7/restore-drill-local.md
"""

from __future__ import annotations

import argparse
import hashlib
import json
import platform
import shutil
import subprocess
import sys
import tempfile
import time
from datetime import UTC, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from drill_common import (  # noqa: E402
    BACKEND,
    CONTAINER,
    PG_SUPERUSER,
    PYTHON,
    ROOT,
    alembic,
    create_db,
    current_revision,
    db_env,
    drop_db,
    psql,
    run,
    smoke,
    smoke_ok,
    table_counts,
    timed,
    wait_ready,
)

SOURCE = "hamz_source_drill_test"
RESTORED = "hamz_restored_drill_test"
API_PORT = 8031


def start_api(db: str, vault: Path) -> subprocess.Popen[bytes]:
    proc = subprocess.Popen(
        [
            str(PYTHON),
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(API_PORT),
        ],
        cwd=BACKEND,
        env=db_env(db, STORAGE_VAULT_PATH=str(vault), EMAIL_VAULT_PATH=str(vault / "emails")),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    wait_ready(f"http://127.0.0.1:{API_PORT}")
    return proc


def verify_checksums(db: str, vault: Path) -> tuple[int, list[str]]:
    rows = psql(
        "SELECT storage_prefix || object_key, checksum FROM document_versions "
        "WHERE document_status::text = 'AVAILABLE';",
        db,
    ).splitlines()
    bad: list[str] = []
    for row in rows:
        key, checksum = row.split("|")
        path = vault / key
        if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != checksum:
            bad.append(key)
    return len(rows), bad


def verify_grants(db: str) -> dict[str, bool]:
    def can(priv: str, table: str) -> bool:
        return psql(f"SELECT has_table_privilege('hamz_app', '{table}', '{priv}');", db) == "t"

    return {
        "app can read/write applicants": (
            can("SELECT", "applicants") and can("INSERT", "applicants")
        ),
        "audit_logs append-only (no UPDATE)": not can("UPDATE", "audit_logs"),
        "audit_logs append-only (no DELETE)": not can("DELETE", "audit_logs"),
        "document_access_logs append-only": not (
            can("UPDATE", "document_access_logs") or can("DELETE", "document_access_logs")
        ),
        "consent_records append-only": not (
            can("UPDATE", "consent_records") or can("DELETE", "consent_records")
        ),
        "rate_limit_events no UPDATE": not can("UPDATE", "rate_limit_events"),
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--evidence", type=Path, required=True)
    parser.add_argument("--applicants", type=int, default=40)
    args = parser.parse_args()

    timings: dict[str, float] = {}
    work = Path(tempfile.mkdtemp(prefix="hamz-restore-drill-"))
    vault = work / "vault"
    vault.mkdir()
    sessions_file = work / "sessions.json"
    dump_file = work / "hamz.dump"
    commit = run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT).stdout.strip()
    started = datetime.now(UTC)
    print(f"Restore drill {started.isoformat()} at {commit}; work dir {work}")

    # 1. Source database with synthetic data -------------------------------------------
    with timed("prepare source (migrate + seed)", timings):
        create_db(SOURCE)
        alembic(SOURCE, "upgrade", "head")
        run(
            [
                str(PYTHON),
                "scripts/seed_loadtest.py",
                "--out",
                str(sessions_file),
                "--applicants",
                str(args.applicants),
                "--consultants",
                "4",
            ],
            cwd=BACKEND,
            env=db_env(SOURCE),
        )
        seed = json.loads(sessions_file.read_text())
        api = start_api(SOURCE, vault)
        try:
            for applicant in seed["applicants"]:
                result = smoke(f"http://127.0.0.1:{API_PORT}", applicant)
                if not smoke_ok(result):
                    raise RuntimeError(f"seeding smoke failed: {result}")
        finally:
            api.terminate()
            api.wait()

    source_rev = current_revision(SOURCE)
    source_counts = table_counts(SOURCE)
    backup_taken_at = datetime.now(UTC)

    # 2. Backup ---------------------------------------------------------------------------
    with timed("pg_dump -Fc", timings), dump_file.open("wb") as fh:
        subprocess.run(
            ["docker", "exec", CONTAINER, "pg_dump", "-Fc", "-U", PG_SUPERUSER, SOURCE],
            check=True,
            stdout=fh,
        )
    dump_size = dump_file.stat().st_size
    dump_sha = hashlib.sha256(dump_file.read_bytes()).hexdigest()

    # 3. Simulated loss -------------------------------------------------------------------
    drop_db(SOURCE)
    lost_at = time.perf_counter()

    # 4. Restore --------------------------------------------------------------------------
    with timed("create target + pg_restore", timings):
        create_db(RESTORED, for_restore=True)
        with dump_file.open("rb") as fh:
            subprocess.run(
                [
                    "docker",
                    "exec",
                    "-i",
                    CONTAINER,
                    "pg_restore",
                    "--exit-on-error",
                    "-U",
                    PG_SUPERUSER,
                    "-d",
                    RESTORED,
                ],
                check=True,
                stdin=fh,
            )

    # 5. Verification ---------------------------------------------------------------------
    with timed("verification", timings):
        restored_rev = current_revision(RESTORED)
        restored_counts = table_counts(RESTORED)
        count_mismatches = {
            t: (source_counts.get(t), restored_counts.get(t))
            for t in set(source_counts) | set(restored_counts)
            if source_counts.get(t) != restored_counts.get(t)
        }
        files_checked, bad_files = verify_checksums(RESTORED, vault)
        grants = verify_grants(RESTORED)
        api = start_api(RESTORED, vault)
        try:
            post_restore_smoke = smoke(f"http://127.0.0.1:{API_PORT}", seed["applicants"][0])
        finally:
            api.terminate()
            api.wait()
        head = alembic(RESTORED, "heads").split()[0]
    recovery_seconds = round(time.perf_counter() - lost_at, 2)

    checks = {
        "schema revision preserved": source_rev == restored_rev == head,
        "row counts identical": not count_mismatches,
        "document checksums verified": files_checked > 0 and not bad_files,
        "least-privilege grants restored": all(grants.values()),
        "API read/write smoke on restored DB": smoke_ok(post_restore_smoke),
        "recovery within RTO 4 h": recovery_seconds < 4 * 3600,
    }
    passed = all(checks.values())

    drop_db(RESTORED)

    rows_total = sum(source_counts.values())
    lines = [
        "# Local backup-and-restore drill (HM-019 rehearsal)",
        "",
        f"**Result: {'PASS' if passed else 'FAIL'}**",
        "",
        "Written for: owner and operations reviewer. This drill was automated and run locally",
        "with synthetic data at no cost. It rehearses the restore procedure and the checks; it is",
        "**not** the AWS RDS point-in-time or S3 version-restore drill, which needs provisioned",
        "infrastructure (ODR-007) and remains open (docs/13-production-runbook.md §0.2).",
        "",
        "| Field | Value |",
        "|---|---|",
        f"| Command | `backend/.venv/bin/python deploy/drills/backup_restore_drill.py "
        f"--evidence {args.evidence}` |",
        f"| Run at (UTC) | {started.strftime('%Y-%m-%d %H:%M:%S')} |",
        f"| Commit | `{commit}` |",
        f"| Environment | Local Docker `postgres:16-alpine` ({CONTAINER}), "
        f"{platform.system()} {platform.machine()} |",
        f"| Data | {args.applicants} synthetic applicants, {rows_total} rows in "
        f"{len(source_counts)} tables, {files_checked} document files |",
        f"| Backup | `pg_dump -Fc`, {dump_size:,} bytes, sha256 `{dump_sha[:16]}...` |",
        f"| Backup taken (UTC) | {backup_taken_at.strftime('%H:%M:%S')} |",
        f"| Schema revision | source `{source_rev}` -> restored `{restored_rev}` (head `{head}`) |",
        f"| Recovery time (loss -> verified) | **{recovery_seconds}s** (ADR-013 RTO 4 h) |",
        "| RPO | Logical dump = point of last dump. Production RPO relies on RDS PITR (~5 min); "
        "not measurable locally |",
        "",
        "## Timings",
        "",
        "| Step | Seconds |",
        "|---|---|",
        *[f"| {k} | {v} |" for k, v in timings.items()],
        "",
        "## Checks",
        "",
        "| Check | Result |",
        "|---|---|",
        *[f"| {k} | {'PASS' if v else 'FAIL'} |" for k, v in checks.items()],
        *[f"| grant: {k} | {'PASS' if v else 'FAIL'} |" for k, v in grants.items()],
        "",
        f"Post-restore API smoke: `{post_restore_smoke}`",
    ]
    if count_mismatches:
        lines += ["", f"Row-count mismatches: `{count_mismatches}`"]
    if bad_files:
        lines += ["", f"Checksum failures: `{bad_files[:10]}`"]
    lines += [
        "",
        "## Exclusions",
        "",
        "- Local disk vault, not S3: S3 non-current-version restore is not exercised.",
        "- No RDS: point-in-time recovery, snapshot restore time and RDS parameter groups are not",
        "  exercised. Timings here are far below what an RDS restore takes (typically 10-30 min).",
        "- Single host: no network or cross-AZ effects.",
        "",
    ]
    args.evidence.parent.mkdir(parents=True, exist_ok=True)
    args.evidence.write_text("\n".join(lines))
    print(f"{'PASS' if passed else 'FAIL'}; evidence written to {args.evidence}")
    shutil.rmtree(work, ignore_errors=True)
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(main())
