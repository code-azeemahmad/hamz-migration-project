"""LOCAL deployment-rollback drill (HM-019 rehearsal). $0, synthetic data only.

Rehearses docs/11 §rollback and docs/13 §rollback with real, immutable container images:

  P1  release N-1 (``--prev-ref``) migrates a fresh database and passes the smoke test;
  P2  release N (``--new-ref``) applies its migrations (forward) and passes the smoke test;
  P3  ROLL BACK THE APP ONLY: N-1 runs against N's schema and must pass the smoke test.
      This proves the "migrations stay backward-compatible for one release" rule, which is
      what makes the documented rollback (redeploy previous tag, forward-fix) safe;
  P4  schema rollback rehearsal on a COPY: ``alembic downgrade`` to N-1's head, N-1 smoke,
      then upgrade again. Production policy remains "never auto-reverse migrations".

Images are built from git worktrees, so they contain exactly the committed code of each ref.

    backend/.venv/bin/python deploy/drills/rollback_drill.py \
        --evidence docs/evidence/phase7/rollback-drill-local.md
"""

from __future__ import annotations

import argparse
import json
import platform
import subprocess
import sys
import tempfile
import time
from datetime import UTC, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from drill_common import (  # noqa: E402
    BACKEND,
    PYTHON,
    ROOT,
    app_url,
    create_db,
    current_revision,
    db_env,
    drop_db,
    migration_url,
    run,
    smoke,
    smoke_ok,
    timed,
    wait_ready,
)

DB = "hamz_rollback_drill_test"
COPY = "hamz_rollback_copy_drill_test"
API_PORT = 8041


def build_image(ref: str, tag: str, work: Path, timings: dict[str, float]) -> str:
    sha = run(["git", "rev-parse", "--short", ref], cwd=ROOT).stdout.strip()
    tree = work / f"tree-{sha}"
    run(["git", "worktree", "add", "--detach", str(tree), sha], cwd=ROOT)
    try:
        with timed(f"docker build {tag} ({sha})", timings):
            run(["docker", "build", "-q", "-t", tag, str(tree / "backend")])
        head = run(
            ["sh", "-c", "ls alembic/versions | sort | tail -1"], cwd=tree / "backend"
        ).stdout.strip()
    finally:
        run(["git", "worktree", "remove", "--force", str(tree)], cwd=ROOT)
    return f"{sha} (latest migration file {head})"


def migrate_with(image: str, db: str, *args: str) -> None:
    run(
        [
            "docker",
            "run",
            "--rm",
            "--network",
            "host",
            "-e",
            "ENVIRONMENT=local",
            "-e",
            f"DATABASE_URL={migration_url(db)}",
            "-e",
            f"MIGRATION_DATABASE_URL={migration_url(db)}",
            image,
            "alembic",
            *args,
        ]
    )


def start_api(image: str, db: str) -> str:
    cid = run(
        [
            "docker",
            "run",
            "-d",
            "--rm",
            "--network",
            "host",
            "-e",
            "ENVIRONMENT=local",
            "-e",
            f"DATABASE_URL={app_url(db)}",
            "-e",
            "LOG_LEVEL=WARNING",
            "-e",
            "RATE_LIMIT_ENABLED=false",
            image,
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(API_PORT),
        ]
    ).stdout.strip()
    try:
        wait_ready(f"http://127.0.0.1:{API_PORT}", seconds=90)
    except RuntimeError as exc:
        logs = subprocess.run(["docker", "logs", cid], capture_output=True, text=True)
        subprocess.run(["docker", "rm", "-f", cid], capture_output=True)
        raise RuntimeError(
            f"API failed to start:\n{logs.stdout[-2000:]}{logs.stderr[-2000:]}"
        ) from exc
    return cid


def stop_api(cid: str) -> None:
    subprocess.run(["docker", "rm", "-f", cid], capture_output=True)


def phase(
    label: str, image: str, db: str, applicant: dict[str, str], timings: dict[str, float]
) -> dict[str, int]:
    with timed(label, timings):
        cid = start_api(image, db)
        try:
            result = smoke(f"http://127.0.0.1:{API_PORT}", applicant)
        finally:
            stop_api(cid)
    print(f"    smoke {result}")
    return result


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--evidence", type=Path, required=True)
    parser.add_argument("--prev-ref", default="9f828f3", help="previous release (N-1)")
    parser.add_argument("--new-ref", default="HEAD", help="release being deployed (N)")
    args = parser.parse_args()

    timings: dict[str, float] = {}
    work = Path(tempfile.mkdtemp(prefix="hamz-rollback-drill-"))
    started = datetime.now(UTC)
    prev_img, new_img = "hamz-api:drill-prev", "hamz-api:drill-new"
    print(f"Rollback drill {started.isoformat()}; work dir {work}")

    prev_desc = build_image(args.prev_ref, prev_img, work, timings)
    new_desc = build_image(args.new_ref, new_img, work, timings)

    results: dict[str, dict[str, int]] = {}
    revisions: dict[str, str] = {}

    # P1: N-1 on a fresh database -------------------------------------------------------
    create_db(DB)
    with timed("P1 migrate with N-1", timings):
        migrate_with(prev_img, DB, "upgrade", "head")
    revisions["P1 after N-1 migrate"] = current_revision(DB)
    seed_file = work / "sessions.json"
    run(
        [
            str(PYTHON),
            "scripts/seed_loadtest.py",
            "--out",
            str(seed_file),
            "--applicants",
            "4",
            "--consultants",
            "1",
        ],
        cwd=BACKEND,
        env=db_env(DB),
    )
    applicant = json.loads(seed_file.read_text())["applicants"][0]
    seed_file.unlink()
    results["P1 N-1 on N-1 schema"] = phase("P1 N-1 smoke", prev_img, DB, applicant, timings)

    # P2: deploy N (forward migration) ---------------------------------------------------
    with timed("P2 migrate with N (forward)", timings):
        migrate_with(new_img, DB, "upgrade", "head")
    revisions["P2 after N migrate"] = current_revision(DB)
    results["P2 N on N schema"] = phase("P2 N smoke", new_img, DB, applicant, timings)

    # P3: roll back the application, keep the schema -------------------------------------
    rollback_start = time.perf_counter()
    results["P3 N-1 on N schema (app rollback)"] = phase(
        "P3 N-1 smoke on N schema", prev_img, DB, applicant, timings
    )
    timings["P3 app rollback total"] = round(time.perf_counter() - rollback_start, 2)

    # P4: schema downgrade rehearsal on a copy ------------------------------------------
    create_db(COPY, template=DB)
    with timed("P4 downgrade copy to N-1 head", timings):
        target = revisions["P1 after N-1 migrate"]
        migrate_with(new_img, COPY, "downgrade", target)
    revisions["P4 copy after downgrade"] = current_revision(COPY)
    results["P4 N-1 on downgraded copy"] = phase(
        "P4 N-1 smoke on downgraded copy", prev_img, COPY, applicant, timings
    )
    with timed("P4 re-upgrade copy", timings):
        migrate_with(new_img, COPY, "upgrade", "head")
    revisions["P4 copy after re-upgrade"] = current_revision(COPY)

    drop_db(COPY)
    drop_db(DB)

    checks = {name: smoke_ok(r) for name, r in results.items()}
    checks["N added a migration (forward step exercised)"] = (
        revisions["P1 after N-1 migrate"] != revisions["P2 after N migrate"]
    )
    checks["downgrade reached N-1 head"] = (
        revisions["P4 copy after downgrade"] == revisions["P1 after N-1 migrate"]
    )
    checks["re-upgrade reached N head"] = (
        revisions["P4 copy after re-upgrade"] == revisions["P2 after N migrate"]
    )
    passed = all(checks.values())
    commit = run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT).stdout.strip()

    lines = [
        "# Local deployment-rollback drill (HM-019 rehearsal)",
        "",
        f"**Result: {'PASS' if passed else 'FAIL'}**",
        "",
        "Written for: owner and operations reviewer. Automated, local, synthetic data, $0.",
        "Uses real container images of two releases. It is **not** the AWS rollback drill",
        "(deploy workflow, ECR tags, SSM), which remains open until infrastructure exists.",
        "",
        "| Field | Value |",
        "|---|---|",
        f"| Command | `backend/.venv/bin/python deploy/drills/rollback_drill.py "
        f"--evidence {args.evidence}` |",
        f"| Run at (UTC) | {started.strftime('%Y-%m-%d %H:%M:%S')} |",
        f"| Drill script commit | `{commit}` |",
        f"| Release N-1 | `{prev_desc}` |",
        f"| Release N | `{new_desc}` |",
        f"| Environment | Local Docker, {platform.system()} {platform.machine()} |",
        "",
        "## Schema revisions",
        "",
        "| Point | alembic_version |",
        "|---|---|",
        *[f"| {k} | `{v}` |" for k, v in revisions.items()],
        "",
        "## Phases",
        "",
        "| Phase | Smoke (ready, me, cases, message, upload) | Result |",
        "|---|---|---|",
        *[f"| {k} | `{v}` | {'PASS' if smoke_ok(v) else 'FAIL'} |" for k, v in results.items()],
        "",
        "## Checks",
        "",
        "| Check | Result |",
        "|---|---|",
        *[f"| {k} | {'PASS' if v else 'FAIL'} |" for k, v in checks.items()],
        "",
        "## Timings",
        "",
        "| Step | Seconds |",
        "|---|---|",
        *[f"| {k} | {v} |" for k, v in timings.items()],
        "",
        "## Exclusions",
        "",
        "- Only the API image is exercised; the web image has no schema coupling and is rolled",
        "  back by redeploying its previous tag in the same way.",
        "- No ECR, SSM or CloudFront: the production deploy workflow itself is not exercised.",
        "",
    ]
    args.evidence.parent.mkdir(parents=True, exist_ok=True)
    args.evidence.write_text("\n".join(lines))
    print(f"{'PASS' if passed else 'FAIL'}; evidence written to {args.evidence}")
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(main())
