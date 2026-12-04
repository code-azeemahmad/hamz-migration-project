"""Seed fresh, SYNTHETIC users for the browser end-to-end (Playwright) suite.

Test databases only: refuses to run unless the runtime database name ends in ``_test``.
Every run creates new, uniquely named users (``e2e.*@example.com``) so tests never
depend on or disturb earlier data:

- a consultant with TOTP MFA,
- an applicant with a portal login,
- a case for that applicant, assigned to the consultant,
- opening hours for the consultant (every day, 07:00-22:00 Melbourne) so the
  booking specs always find free times.

Prints one JSON object to stdout with the generated passwords and the consultant's
TOTP secret. The Playwright global setup reads it into process memory only; nothing
is written to disk. These are throwaway credentials for synthetic test accounts.

    DATABASE_URL=...hamz_test python scripts/seed_e2e.py
"""

from __future__ import annotations

import json
import secrets
import string
import sys
from datetime import UTC, datetime, time

import pyotp
from sqlalchemy import create_engine, select, update
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.appointments import ConsultantAvailabilityRule
from app.models.cases import Case
from app.models.enums import MfaType, UserStatus
from app.models.identity import Role, User, UserMfaMethod, UserRole
from app.models.intake import Applicant
from app.repositories.case_repo import CaseRepository
from app.security.encryption import LocalFernetEncryptor
from app.security.passwords import hash_password


def _guard() -> str:
    settings = get_settings()
    db_name = make_url(settings.database_url).database or ""
    if settings.environment not in {"local", "test"} or not db_name.endswith("_test"):
        sys.exit(
            f"Refusing to seed E2E data: environment={settings.environment!r}, "
            f"database={db_name!r}. A *_test database is required."
        )
    return settings.database_url


def _password() -> str:
    alphabet = string.ascii_letters + string.digits
    return "E2e-" + "".join(secrets.choice(alphabet) for _ in range(16)) + "#9"


def _user(db: Session, *, email: str, full_name: str, role_code: str, password: str) -> User:
    user = User(
        email=email,
        email_normalized=email,
        full_name=full_name,
        password_hash=hash_password(password),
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


def seed() -> dict[str, object]:
    database_url = _guard()
    engine = create_engine(database_url, future=True)
    uid = secrets.token_hex(4)

    with Session(engine) as db:
        cons_pw, app_pw = _password(), _password()
        consultant = _user(
            db,
            email=f"e2e.consultant.{uid}@example.com",
            full_name=f"E2E Consultant {uid}",
            role_code="consultant",
            password=cons_pw,
        )
        totp_secret = pyotp.random_base32()
        db.add(
            UserMfaMethod(
                user_id=consultant.id,
                method_type=MfaType.TOTP,
                secret_ciphertext=LocalFernetEncryptor().encrypt(totp_secret),
                is_active=True,
            )
        )
        consultant.mfa_enabled = True

        app_email = f"e2e.applicant.{uid}@example.com"
        app_user = _user(
            db,
            email=app_email,
            full_name=f"E2E Applicant {uid}",
            role_code="applicant",
            password=app_pw,
        )
        applicant = Applicant(
            user_id=app_user.id,
            full_name=f"E2E Applicant {uid}",
            email_normalized=app_email,
            preferred_timezone="Asia/Karachi",
            assigned_consultant_id=consultant.id,
        )
        db.add(applicant)
        db.flush()

        case = Case(
            case_reference=CaseRepository(db).generate_case_reference(),
            applicant_id=applicant.id,
            visa_subclass_code="189",
            title=f"E2E Skilled Independent {uid}",
            assigned_consultant_id=consultant.id,
        )
        db.add(case)
        # Earlier runs' E2E consultants stop offering times, so slot searches stay small.
        db.execute(
            update(ConsultantAvailabilityRule)
            .where(
                ConsultantAvailabilityRule.consultant_user_id.in_(
                    select(User.id).where(User.email_normalized.like("e2e.consultant.%"))
                ),
                ConsultantAvailabilityRule.is_active.is_(True),
            )
            .values(is_active=False)
        )
        for day_of_week in range(7):
            db.add(
                ConsultantAvailabilityRule(
                    consultant_user_id=consultant.id,
                    iana_timezone="Australia/Melbourne",
                    day_of_week=day_of_week,
                    local_start_time=time(7, 0),
                    local_end_time=time(22, 0),
                    is_active=True,
                )
            )
        db.commit()

        return {
            "uid": uid,
            "consultant": {
                "id": str(consultant.id),
                "email": consultant.email,
                "password": cons_pw,
                "totp_secret": totp_secret,
                "full_name": consultant.full_name,
            },
            "applicant": {
                "email": app_email,
                "password": app_pw,
                "full_name": applicant.full_name,
            },
            "case": {"id": str(case.id), "reference": case.case_reference, "title": case.title},
        }


if __name__ == "__main__":
    print(json.dumps(seed()))
