"""Re-encrypt stored application secrets with the newest key of the ring (WP14D, SEC-05).

Covers every column encrypted with the application key ring:
  - user_mfa_methods.secret_ciphertext         (TOTP secrets)
  - meeting_details.join_url_ciphertext        (video meeting links)
  - background_jobs.payload_json.sealed_context (sealed email links in queued jobs)

Rotation procedure (docs/13-production-runbook.md §0.9):
  1. Generate a new key and PREPEND it to ENCRYPTION_KEYS (newest first), deploy.
  2. Run this script (dry run first):
       python scripts/rotate_encryption_keys.py --dry-run
       python scripts/rotate_encryption_keys.py
  3. When it reports 0 rows still on old keys, remove the old key, deploy.

Safe to re-run: rows already on the newest key are skipped. Rows are locked (waiting for, not
skipping, rows the API or worker holds) and updated in small batches, so the services can keep
running. After a real run a verification pass re-reads every value and the script prints OK
only if none is still on an older key (WP14E C1). No plaintext or key material is
printed; only counts. Exit code 1 if any row cannot be decrypted with the current ring
(then do NOT drop old keys).
"""

from __future__ import annotations

import argparse
import sys
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.models.appointments import MeetingDetail
from app.models.enums import DeliveryStatus
from app.models.identity import UserMfaMethod
from app.models.operations import BackgroundJob
from app.security.encryption import KeyRingEncryptor
from app.services.notification_service import SEALED_CONTEXT_KEY

BATCH = 200


@dataclass
class Tally:
    checked: int = 0
    rotated: int = 0
    current: int = 0
    unreadable: int = 0


def _rotate_value(ring: KeyRingEncryptor, value: str, tally: Tally, dry_run: bool) -> str | None:
    """Return the new ciphertext, or None if unchanged/unreadable."""
    tally.checked += 1
    if ring.is_current(value):
        tally.current += 1
        return None
    try:
        new_value = ring.rotate(value)
    except Exception:
        tally.unreadable += 1
        return None
    tally.rotated += 1
    return None if dry_run else new_value


def _rotate_column(db: Session, ring: KeyRingEncryptor, model, column: str, dry_run: bool) -> Tally:  # type: ignore[no-untyped-def]
    tally = Tally()
    attr = getattr(model, column)
    last_id = None
    while True:
        stmt = (
            select(model).where(attr.is_not(None)).order_by(model.id).limit(BATCH).with_for_update()
        )
        if last_id is not None:
            stmt = stmt.where(model.id > last_id)
        rows = db.scalars(stmt).all()
        if not rows:
            break
        for row in rows:
            new_value = _rotate_value(ring, getattr(row, column), tally, dry_run)
            if new_value is not None:
                setattr(row, column, new_value)
        last_id = rows[-1].id
        if dry_run:
            db.rollback()
        else:
            db.commit()
    return tally


def _rotate_sealed_jobs(db: Session, ring: KeyRingEncryptor, dry_run: bool) -> Tally:
    tally = Tally()
    open_statuses = [DeliveryStatus.QUEUED, DeliveryStatus.SENDING, DeliveryStatus.FAILED]
    last_id = None
    while True:
        stmt = (
            select(BackgroundJob)
            .where(BackgroundJob.status.in_(open_statuses))
            .where(BackgroundJob.payload_json.has_key(SEALED_CONTEXT_KEY))
            .order_by(BackgroundJob.id)
            .limit(BATCH)
            .with_for_update()
        )
        if last_id is not None:
            stmt = stmt.where(BackgroundJob.id > last_id)
        jobs = db.scalars(stmt).all()
        if not jobs:
            break
        for job in jobs:
            sealed = job.payload_json.get(SEALED_CONTEXT_KEY)
            if not isinstance(sealed, str):
                continue
            new_value = _rotate_value(ring, sealed, tally, dry_run)
            if new_value is not None:
                job.payload_json = {**job.payload_json, SEALED_CONTEXT_KEY: new_value}
        last_id = jobs[-1].id
        if dry_run:
            db.rollback()
        else:
            db.commit()
    return tally


def run(db: Session, ring: KeyRingEncryptor, dry_run: bool) -> dict[str, Tally]:
    return {
        "user_mfa_methods.secret_ciphertext": _rotate_column(
            db, ring, UserMfaMethod, "secret_ciphertext", dry_run
        ),
        "meeting_details.join_url_ciphertext": _rotate_column(
            db, ring, MeetingDetail, "join_url_ciphertext", dry_run
        ),
        "background_jobs.sealed_context": _rotate_sealed_jobs(db, ring, dry_run),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--dry-run", action="store_true", help="count only; change nothing")
    args = parser.parse_args(argv)

    ring = KeyRingEncryptor()
    print(f"key ring: {ring.key_count} key(s); newest first{' (DRY RUN)' if args.dry_run else ''}")
    with SessionLocal() as db:
        results = run(db, ring, args.dry_run)
    unreadable = 0
    remaining = 0
    if not args.dry_run:
        with SessionLocal() as db:
            check = run(db, ring, dry_run=True)
        remaining = sum(t.rotated for t in check.values())
        unreadable_after = sum(t.unreadable for t in check.values())
        print(
            f"verification: {remaining} value(s) still on an older key, "
            f"{unreadable_after} unreadable"
        )
    for name, t in results.items():
        verb = "would rotate" if args.dry_run else "rotated"
        print(
            f"{name}: checked {t.checked}, already current {t.current}, "
            f"{verb} {t.rotated}, unreadable {t.unreadable}"
        )
        unreadable += t.unreadable
    if remaining:
        print(
            "ERROR: values were written during the run and are still on an older key. "
            "Run the script again; do NOT remove old keys yet."
        )
        return 1
    if unreadable:
        print(
            f"ERROR: {unreadable} value(s) cannot be decrypted by any key in the ring. "
            "Do NOT remove old keys."
        )
        return 1
    print("OK: all values readable" + ("" if args.dry_run else " and now on the newest key"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
