"""Seed SYNTHETIC users and ready-made sessions for the Phase 7 load test (HM-037).

Test databases only: refuses to run unless the environment is local/test and the database
name ends in ``_test``. Creates, per run:

- ``--consultants`` consultants (MFA-verified sessions, as after a real TOTP step),
- ``--applicants`` applicants, each with a case assigned round-robin to a consultant and a
  pre-issued portal session.

Sessions are issued directly so the load test measures the application, not argon2 password
hashing (login cost is measured separately by a small number of real logins in k6).

Writes one JSON file (mode 600) with the throwaway session/CSRF tokens. Keep it outside the
repository (e.g. the session scratchpad) and delete it after the run.

    DATABASE_URL=...hamz_test python scripts/seed_loadtest.py --out /path/sessions.json
"""

from __future__ import annotations

import argparse
import json
import os
import secrets
import string
import sys
from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import create_engine, select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.cases import Case
from app.models.enums import UserStatus
from app.models.identity import Role, User, UserRole
from app.models.intake import Applicant
from app.repositories.case_repo import CaseRepository
from app.security.passwords import hash_password
from app.security.sessions import SessionService


def _guard() -> str:
    settings = get_settings()
    db_name = make_url(settings.database_url).database or ""
    if settings.environment not in {"local", "test"} or not db_name.endswith("_test"):
        sys.exit(
            f"Refusing to seed load-test data: environment={settings.environment!r}, "
            f"database={db_name!r}. A *_test database is required."
        )
    return os.getenv("MIGRATION_DATABASE_URL") or settings.database_url


def _password() -> str:
    alphabet = string.ascii_letters + string.digits
    return "Load-" + "".join(secrets.choice(alphabet) for _ in range(16)) + "#9"


def _user(db: Session, *, email: str, name: str, role_code: str, password_hash: str) -> User:
    user = User(
        email=email,
        email_normalized=email,
        full_name=name,
        password_hash=password_hash,
        status=UserStatus.ACTIVE,
        email_verified_at=datetime.now(UTC),
    )
    db.add(user)
    db.flush()
    role = db.scalar(select(Role).where(Role.code == role_code))
    if role is None:
        sys.exit(f"Role {role_code!r} missing; run migrations first.")
    db.add(UserRole(user_id=user.id, role_id=role.id))
    db.flush()
    return user


def seed(applicants: int, consultants: int) -> dict[str, object]:
    engine = create_engine(_guard(), future=True)
    run = uuid4().hex[:8]
    password = _password()
    password_hash = hash_password(password)  # one hash shared by all synthetic users
    out: dict[str, object] = {"run": run, "password": password, "staff": [], "applicants": []}

    with Session(engine) as db:
        sessions = SessionService(db)
        staff: list[User] = []
        for i in range(consultants):
            user = _user(
                db,
                email=f"load.{run}.consultant{i}@example.com",
                name=f"Load Consultant {i}",
                role_code="consultant",
                password_hash=password_hash,
            )
            staff.append(user)
            issued = sessions.create_session(user_id=user.id, mfa_verified=True)
            out["staff"].append(  # type: ignore[union-attr]
                {"session": issued.raw_session_token, "csrf": issued.raw_csrf_token}
            )

        repo = CaseRepository(db)
        for i in range(applicants):
            email = f"load.{run}.applicant{i}@example.com"
            consultant = staff[i % len(staff)]
            applicant = Applicant(
                full_name=f"Load Applicant {i}",
                email_normalized=email,
                assigned_consultant_id=consultant.id,
            )
            db.add(applicant)
            db.flush()
            case = Case(
                case_reference=repo.generate_case_reference(),
                applicant_id=applicant.id,
                visa_subclass_code="189",
                title=f"Load synthetic case {i}",
                assigned_consultant_id=consultant.id,
            )
            db.add(case)
            user = _user(
                db,
                email=email,
                name=f"Load Applicant {i}",
                role_code="applicant",
                password_hash=password_hash,
            )
            applicant.user_id = user.id
            db.flush()
            issued = sessions.create_session(user_id=user.id)
            out["applicants"].append(  # type: ignore[union-attr]
                {
                    "email": email,
                    "case_id": str(case.id),
                    "session": issued.raw_session_token,
                    "csrf": issued.raw_csrf_token,
                }
            )
        db.commit()
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True, help="JSON output path (outside the repo)")
    parser.add_argument("--applicants", type=int, default=60)
    parser.add_argument("--consultants", type=int, default=6)
    args = parser.parse_args()
    data = seed(args.applicants, args.consultants)
    fd = os.open(args.out, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as fh:
        json.dump(data, fh)
    print(f"seeded run {data['run']}: {args.applicants} applicants, {args.consultants} consultants")


if __name__ == "__main__":
    main()
