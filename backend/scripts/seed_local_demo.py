"""Seed a small, clearly labelled SYNTHETIC demo dataset into the local database.

Local development only. Refuses to run unless ENVIRONMENT is "local" and the
database is ``hamz_local`` or a ``*_test`` database. Every record is fictional;
emails use the reserved ``example.com`` domain.

Safe to re-run: existing demo users get a fresh password and MFA secret, and
demo records are only created once.

Credentials are generated per run, printed once to the terminal, and stored only
as a password hash / encrypted TOTP secret. Nothing secret is written to the repo.

Run inside the backend container so MFA secrets use the same encryption key as
the running API:

    docker exec -i hamz-local-backend python - < backend/scripts/seed_local_demo.py
"""

from __future__ import annotations

import secrets
import string
import sys
from datetime import UTC, datetime, time, timedelta
from zoneinfo import ZoneInfo

import pyotp
from sqlalchemy import create_engine, delete, select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.business import BUSINESS_OFFICE_ADDRESS
from app.core.config import get_settings
from app.models.appointments import Appointment, ConsultantAvailabilityRule, MeetingDetail
from app.models.cases import Case, CaseEvent, InternalNote, Task
from app.models.documents import DocumentRequest
from app.models.enums import (
    AppointmentStatus,
    CaseClientStatus,
    CaseInternalStatus,
    DocCategory,
    DocRequestStatus,
    EnquiryStatus,
    EnquiryType,
    MeetingMode,
    MfaType,
    TaskPriority,
    TaskStatus,
    UserStatus,
)
from app.models.identity import Role, User, UserMfaMethod, UserRole
from app.models.intake import Applicant, Enquiry
from app.repositories.appointment_repo import AppointmentRepository
from app.repositories.case_repo import CaseRepository
from app.security.encryption import LocalFernetEncryptor
from app.security.passwords import hash_password

MELBOURNE = ZoneInfo("Australia/Melbourne")
DEMO_TAG = "[DEMO]"

DEMO_ADMIN = "demo.admin@example.com"
DEMO_CONSULTANT = "demo.consultant@example.com"
DEMO_APPLICANT = "demo.applicant@example.com"


def _guard() -> None:
    settings = get_settings()
    db_name = make_url(settings.database_url).database or ""
    if settings.environment != "local" or not (
        db_name == "hamz_local" or db_name.endswith("_test")
    ):
        sys.exit(
            f"Refusing to seed: environment={settings.environment!r}, database={db_name!r}. "
            "Local development only."
        )


def _password() -> str:
    alphabet = string.ascii_letters + string.digits
    core = "".join(secrets.choice(alphabet) for _ in range(14))
    return f"Demo-{core}#7"


def _upsert_user(db: Session, *, email: str, full_name: str, role_code: str, password: str) -> User:
    user = db.scalar(select(User).where(User.email_normalized == email))
    if user is None:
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
    else:
        user.password_hash = hash_password(password)
        user.status = UserStatus.ACTIVE
        user.failed_login_count = 0
        user.locked_until = None

    role = db.scalar(select(Role).where(Role.code == role_code))
    if role is None:
        sys.exit(f"Role {role_code!r} missing; run migrations first.")
    if db.get(UserRole, (user.id, role.id)) is None:
        db.add(UserRole(user_id=user.id, role_id=role.id))
    db.flush()
    return user


def _reset_totp(db: Session, user: User, encryptor: LocalFernetEncryptor) -> str:
    db.execute(
        delete(UserMfaMethod).where(
            UserMfaMethod.user_id == user.id, UserMfaMethod.method_type == MfaType.TOTP
        )
    )
    secret = pyotp.random_base32()
    db.add(
        UserMfaMethod(
            user_id=user.id,
            method_type=MfaType.TOTP,
            secret_ciphertext=encryptor.encrypt(secret),
            is_active=True,
        )
    )
    user.mfa_enabled = True
    db.flush()
    return secret


def _next_weekday_at(weekday: int, hour: int, min_days_ahead: int) -> datetime:
    """Next Melbourne-local date with the given weekday (Mon=0) at `hour`, as UTC."""
    day = datetime.now(MELBOURNE).date() + timedelta(days=min_days_ahead)
    while day.weekday() != weekday:
        day += timedelta(days=1)
    return datetime.combine(day, time(hour, 0), tzinfo=MELBOURNE).astimezone(UTC)


def seed() -> None:
    _guard()
    settings = get_settings()
    engine = create_engine(settings.database_url, future=True)
    encryptor = LocalFernetEncryptor()
    creds: list[tuple[str, str, str, str | None]] = []

    with Session(engine) as db:
        # --- Users -------------------------------------------------------
        pw_admin, pw_cons, pw_app = _password(), _password(), _password()
        admin = _upsert_user(
            db,
            email=DEMO_ADMIN,
            full_name="Demo Administrator",
            role_code="super_admin",
            password=pw_admin,
        )
        consultant = _upsert_user(
            db,
            email=DEMO_CONSULTANT,
            full_name="Demo Consultant",
            role_code="consultant",
            password=pw_cons,
        )
        applicant_user = _upsert_user(
            db,
            email=DEMO_APPLICANT,
            full_name="Ayesha Demo",
            role_code="applicant",
            password=pw_app,
        )
        creds.append(("super_admin", DEMO_ADMIN, pw_admin, _reset_totp(db, admin, encryptor)))
        creds.append(
            ("consultant", DEMO_CONSULTANT, pw_cons, _reset_totp(db, consultant, encryptor))
        )
        creds.append(("applicant", DEMO_APPLICANT, pw_app, None))

        # --- Applicant profile -------------------------------------------
        applicant = db.scalar(select(Applicant).where(Applicant.email_normalized == DEMO_APPLICANT))
        if applicant is None:
            applicant = Applicant(
                user_id=applicant_user.id,
                full_name="Ayesha Demo",
                email_normalized=DEMO_APPLICANT,
                preferred_timezone="Asia/Karachi",
                assigned_consultant_id=consultant.id,
            )
            db.add(applicant)
            db.flush()
        else:
            applicant.user_id = applicant_user.id

        # --- Consultant availability (Mon-Wed 10:00-16:00 Melbourne) ------
        has_rules = db.scalar(
            select(ConsultantAvailabilityRule).where(
                ConsultantAvailabilityRule.consultant_user_id == consultant.id
            )
        )
        if has_rules is None:
            for dow in (0, 1, 2):
                db.add(
                    ConsultantAvailabilityRule(
                        consultant_user_id=consultant.id,
                        iana_timezone="Australia/Melbourne",
                        day_of_week=dow,
                        local_start_time=time(10, 0),
                        local_end_time=time(16, 0),
                    )
                )

        # --- Enquiries for the staff queue -------------------------------
        demo_enquiries = [
            (
                "Bilal Demo",
                "demo.bilal@example.com",
                "SKILLED_MIGRATION",
                EnquiryStatus.NEW,
                "Civil engineer, 6 years' experience. Am I eligible for subclass 189 or 190?",
            ),
            (
                "Sara Demo",
                "demo.sara@example.com",
                "STUDENT_VISA",
                EnquiryStatus.NEW,
                "Offer for a Master of IT in Melbourne. What do I need for subclass 500?",
            ),
            (
                "Omar Demo",
                "demo.omar@example.com",
                "PARTNER_VISA",
                EnquiryStatus.UNDER_REVIEW,
                "My partner is an Australian citizen. We have lived together for 2 years.",
            ),
        ]
        for name, email, category, status, message in demo_enquiries:
            if db.scalar(select(Enquiry).where(Enquiry.email_normalized == email)) is None:
                db.add(
                    Enquiry(
                        enquiry_type=EnquiryType.GENERAL_CONTACT,
                        status=status,
                        full_name=name,
                        email_normalized=email,
                        preferred_contact_method="EMAIL",
                        category=category,
                        message=f"{DEMO_TAG} {message}",
                        source_page="/contact",
                    )
                )

        # --- Case with history, internal note, tasks, document request ----
        case = db.scalar(
            select(Case).where(Case.applicant_id == applicant.id, Case.title.like(f"{DEMO_TAG}%"))
        )
        if case is None:
            case = Case(
                case_reference=CaseRepository(db).generate_case_reference(),
                applicant_id=applicant.id,
                assigned_consultant_id=consultant.id,
                visa_subclass_code="189",
                title=f"{DEMO_TAG} Skilled Independent visa",
                internal_status=CaseInternalStatus.DOCUMENTS_REQUESTED,
                client_visible_status=CaseClientStatus.ACTION_REQUIRED,
            )
            db.add(case)
            db.flush()
            db.add_all(
                [
                    CaseEvent(
                        case_id=case.id,
                        actor_user_id=consultant.id,
                        event_type="STATUS_CHANGED",
                        from_status=None,
                        to_status=CaseClientStatus.RECEIVED.value,
                        is_client_visible=True,
                        summary="We have received your enquiry and opened your case.",
                    ),
                    CaseEvent(
                        case_id=case.id,
                        actor_user_id=consultant.id,
                        event_type="STATUS_CHANGED",
                        from_status=CaseClientStatus.RECEIVED.value,
                        to_status=CaseClientStatus.ACTION_REQUIRED.value,
                        is_client_visible=True,
                        summary="Please upload your passport and skills assessment.",
                    ),
                    CaseEvent(
                        case_id=case.id,
                        actor_user_id=consultant.id,
                        event_type="STATUS_CHANGED",
                        from_status=CaseInternalStatus.INITIAL_REVIEW.value,
                        to_status=CaseInternalStatus.DOCUMENTS_REQUESTED.value,
                        is_client_visible=False,
                        summary="Points estimate 75; confirm English test validity before EOI.",
                    ),
                    InternalNote(
                        case_id=case.id,
                        applicant_id=applicant.id,
                        author_user_id=consultant.id,
                        body=f"{DEMO_TAG} Staff-only: explain employment gap Mar-Aug 2023.",
                        is_pinned=True,
                    ),
                    Task(
                        case_id=case.id,
                        applicant_id=applicant.id,
                        assigned_to_user_id=consultant.id,
                        created_by_user_id=consultant.id,
                        title="Check skills assessment outcome letter",
                        status=TaskStatus.OPEN,
                        priority=TaskPriority.HIGH,
                        due_at=datetime.now(UTC) + timedelta(days=7),
                    ),
                    Task(
                        case_id=case.id,
                        applicant_id=applicant.id,
                        assigned_to_user_id=consultant.id,
                        created_by_user_id=consultant.id,
                        title="Prepare points calculation summary",
                        status=TaskStatus.IN_PROGRESS,
                        priority=TaskPriority.MEDIUM,
                    ),
                    DocumentRequest(
                        applicant_id=applicant.id,
                        case_id=case.id,
                        requested_by_user_id=consultant.id,
                        category=DocCategory.IDENTITY,
                        title="Passport bio page",
                        instructions="A clear colour scan of the photo page (PDF or JPG).",
                        status=DocRequestStatus.REQUESTED,
                        due_at=datetime.now(UTC) + timedelta(days=10),
                    ),
                    DocumentRequest(
                        applicant_id=applicant.id,
                        case_id=case.id,
                        requested_by_user_id=consultant.id,
                        category=DocCategory.EMPLOYMENT,
                        title="Skills assessment outcome letter",
                        instructions="The full outcome letter from your assessing authority.",
                        status=DocRequestStatus.REQUESTED,
                    ),
                ]
            )

        # --- Upcoming in-person consultation ------------------------------
        existing_appt = db.scalar(
            select(Appointment).where(
                Appointment.applicant_id == applicant.id,
                Appointment.status == AppointmentStatus.CONFIRMED,
                Appointment.starts_at > datetime.now(UTC),
            )
        )
        if existing_appt is None:
            repo = AppointmentRepository(db)
            c_type = repo.get_consultation_type_by_code("STRATEGY_60")
            if c_type is None:
                sys.exit("Consultation type STRATEGY_60 missing; run migrations first.")
            start = _next_weekday_at(1, 11, min_days_ahead=3)  # a Tuesday, 11:00 Melbourne
            end = start + timedelta(minutes=c_type.duration_minutes)
            appt = Appointment(
                applicant_id=applicant.id,
                consultant_user_id=consultant.id,
                consultation_type_id=c_type.id,
                case_id=case.id,
                status=AppointmentStatus.CONFIRMED,
                starts_at=start,
                ends_at=end,
                effective_starts_at=start - timedelta(minutes=c_type.buffer_before_minutes),
                effective_ends_at=end + timedelta(minutes=c_type.buffer_after_minutes),
                buffer_before_minutes=c_type.buffer_before_minutes,
                buffer_after_minutes=c_type.buffer_after_minutes,
                applicant_timezone="Asia/Karachi",
                consultant_timezone="Australia/Melbourne",
                meeting_mode=MeetingMode.IN_PERSON_MELBOURNE,
            )
            repo.create_appointment(appt)
            db.add(
                MeetingDetail(
                    appointment_id=appt.id,
                    meeting_provider="IN_PERSON",
                    office_location=BUSINESS_OFFICE_ADDRESS,
                )
            )

        db.commit()
        case_ref = case.case_reference

    print("\nSynthetic demo data seeded into the local database (fictional records only).")
    print(f"Demo case: {case_ref}\n")
    print("Sign in at http://localhost:3000/login  (credentials shown once; re-run to rotate)\n")
    for role, email, password, totp in creds:
        print(f"  {role:<12} {email:<30} password: {password}")
        if totp:
            uri = pyotp.TOTP(totp).provisioning_uri(
                name=email, issuer_name="HAMZ Migration (local demo)"
            )
            print(f"  {'':<12} MFA secret (add to an authenticator app): {totp}")
            print(f"  {'':<12} otpauth URI: {uri}")
    print()


if __name__ == "__main__":
    seed()
