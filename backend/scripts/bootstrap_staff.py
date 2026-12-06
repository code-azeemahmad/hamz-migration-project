"""Create or update a staff account and email it a set-password link (HM-039).

Production has no self-service staff sign-up and no admin screen for creating staff, so the
first super admin and each consultant are created with this operator script. It is safe to
re-run: an existing user only gains the roles given (roles are never removed) and gets a
fresh set-password link, which is how an expired link is replaced.

    docker compose -f /opt/hamz/deploy/docker-compose.prod.yml exec -T api \\
        python scripts/bootstrap_staff.py --email person@example.com \\
        --name "Full Name" --role super_admin --role consultant

What it does, in one transaction per step:
  1. Creates the user (ACTIVE, email treated as verified because the operator supplied it and
     the set-password link proves control of it) with a random password nobody knows, or
     loads the existing user.
  2. Adds the requested staff roles and writes a STAFF_ACCOUNT_BOOTSTRAPPED audit record.
  3. Issues a single-use password-reset token; the worker emails the link (SES). The link
     expires after AUTH_TOKEN_TTL_MINUTES.

On first sign-in the person sets up an authenticator app (staff MFA is mandatory). No
password, token, link or MFA secret is printed or logged; output is the user id, a masked
email and the roles. Staff and applicant accounts stay separate: an applicant account is
refused.
"""

from __future__ import annotations

import argparse
import secrets
import sys
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import SessionLocal
from app.models.enums import UserStatus
from app.models.identity import Role, User, UserRole
from app.security.audit import AuditService
from app.security.auth_tokens import AuthTokenService
from app.security.mfa import STAFF_MFA_ROLES
from app.security.passwords import hash_password

STAFF_ROLES = sorted(STAFF_MFA_ROLES)


class BootstrapError(Exception):
    """A refusal the operator must resolve; nothing was changed."""


def _unusable_password() -> str:
    """Random, never disclosed; the fixed suffix satisfies the password-strength policy."""
    return f"{secrets.token_urlsafe(48)}aA1!"


def mask_email(email: str) -> str:
    local, _, domain = email.partition("@")
    return f"{local[:1]}***@{domain}"


def _normalize_email(raw: str) -> str:
    email = raw.strip().lower()
    local, sep, domain = email.partition("@")
    if not sep or not local or "." not in domain or any(c.isspace() for c in email):
        raise BootstrapError("--email is not a valid email address.")
    return email


def bootstrap_staff(
    db: Session, *, email: str, full_name: str, roles: list[str]
) -> tuple[User, bool, list[str]]:
    """Create or update the staff user. Returns (user, created, roles_added)."""
    email = _normalize_email(email)
    full_name = full_name.strip()
    if not full_name or len(full_name) > 160:
        raise BootstrapError("--name must be 1-160 characters.")
    wanted = sorted(set(roles))
    invalid = [r for r in wanted if r not in STAFF_MFA_ROLES]
    if not wanted or invalid:
        raise BootstrapError(f"--role must be one or more of {', '.join(STAFF_ROLES)}.")

    role_rows = {r.code: r for r in db.scalars(select(Role).where(Role.code.in_(wanted)))}
    missing = [r for r in wanted if r not in role_rows]
    if missing:
        raise BootstrapError(f"Roles missing from the database: {missing}. Run migrations.")

    user = db.scalar(select(User).where(User.email_normalized == email))
    created = user is None
    if user is None:
        user = User(
            email=email,
            email_normalized=email,
            full_name=full_name,
            # Unknown to everyone: the person chooses a password through the emailed link.
            password_hash=hash_password(_unusable_password()),
            status=UserStatus.ACTIVE,
            email_verified_at=datetime.now(UTC),
        )
        db.add(user)
        db.flush()
    else:
        current = set(
            db.scalars(
                select(Role.code)
                .join(UserRole, UserRole.role_id == Role.id)
                .where(UserRole.user_id == user.id)
            )
        )
        if "applicant" in current:
            raise BootstrapError(
                "This email belongs to an applicant account. Use a different email for staff."
            )
        if user.status != UserStatus.ACTIVE:
            raise BootstrapError(
                f"Account status is {user.status.value}; it was not changed. Resolve it first."
            )

    added: list[str] = []
    for code in wanted:
        if db.get(UserRole, (user.id, role_rows[code].id)) is None:
            db.add(UserRole(user_id=user.id, role_id=role_rows[code].id))
            added.append(code)

    AuditService(db).record(
        action="STAFF_ACCOUNT_BOOTSTRAPPED",
        resource_type="USER",
        resource_id=user.id,
        outcome="ALLOW",
        actor_role="operator_script",
        metadata={"created": created, "roles_added": added, "roles_requested": wanted},
    )
    db.commit()
    return user, created, added


def send_set_password_link(db: Session, *, email: str) -> None:
    token = AuthTokenService(db).issue_password_reset_token(email=_normalize_email(email))
    if token is None:  # pragma: no cover - the user was just created or loaded
        raise BootstrapError("User not found when issuing the set-password link.")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", required=True, help="Full name shown in the staff console.")
    parser.add_argument("--role", action="append", required=True, choices=STAFF_ROLES, dest="roles")
    parser.add_argument(
        "--no-email",
        action="store_true",
        help="Only create/update the account; do not send a set-password link.",
    )
    args = parser.parse_args(argv)

    try:
        with SessionLocal() as db:
            user, created, added = bootstrap_staff(
                db, email=args.email, full_name=args.name, roles=args.roles
            )
            if not args.no_email:
                send_set_password_link(db, email=args.email)
    except BootstrapError as exc:
        print(f"REFUSED: {exc}", file=sys.stderr)
        return 2

    ttl = get_settings().auth_token_ttl_minutes
    print(f"{'Created' if created else 'Updated'} staff user {user.id} ({mask_email(args.email)})")
    print(f"Roles added: {', '.join(added) or 'none (already held)'}")
    if args.no_email:
        print("No set-password link sent (--no-email).")
    else:
        print(f"Set-password email queued; the link expires in {ttl} minutes.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
