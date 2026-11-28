import hashlib

from sqlalchemy import text
from sqlalchemy.orm import Session


def derive_advisory_lock_key(namespace: str, identifier: str) -> int:
    """Derive a deterministic 64-bit signed integer lock key for PostgreSQL advisory locks."""
    payload = f"{namespace}:{identifier}".encode()
    digest = hashlib.sha256(payload).digest()
    return int.from_bytes(digest[:8], byteorder="big", signed=True)


def acquire_advisory_xact_lock(db: Session, lock_key: int) -> None:
    """Acquire an exclusive transaction-level PostgreSQL advisory lock.

    Blocks until the lock is acquired. The lock is automatically released by
    PostgreSQL when the current transaction commits or rolls back.
    """
    db.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": lock_key})


def get_intake_duplicate_lock_key(email_normalized: str, category: str) -> int:
    """Derive deterministic advisory lock key for intake duplicate prevention.

    Normalized policy: email_normalized + category.
    """
    normalized_key = f"{email_normalized.strip().lower()}:{category.strip().lower()}"
    return derive_advisory_lock_key("intake_duplicate", normalized_key)


def get_case_sequence_lock_key(year: int) -> int:
    """Derive deterministic advisory lock key for annual case reference allocation."""
    return derive_advisory_lock_key("case_sequence", str(year))
