from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.enums import ApplicantStatus, EnquiryStatus, EnquiryType
from app.models.intake import Applicant, ConsentRecord, Enquiry


class EnquiryRepository:
    """Data-access operations for public and applicant enquiries, consent, and applicant linking."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def get_by_id(self, enquiry_id: UUID) -> Enquiry | None:
        return self._db.get(Enquiry, enquiry_id)

    def check_recent_duplicate(
        self,
        *,
        email_normalized: str,
        category: str,
        window_minutes: int = 10,
    ) -> bool:
        """Check if an identical email + category enquiry was received recently."""
        cutoff = datetime.now(UTC) - timedelta(minutes=window_minutes)
        query = select(func.count(Enquiry.id)).where(
            Enquiry.email_normalized == email_normalized,
            Enquiry.category == category,
            Enquiry.created_at >= cutoff,
        )
        count = self._db.scalar(query) or 0
        return count > 0

    def create_with_consent(
        self,
        *,
        full_name: str,
        email_normalized: str,
        phone: str | None,
        preferred_contact_method: str,
        category: str,
        message: str,
        source_page: str | None,
        consent_text_hash: str,
        policy_version: str,
        enquiry_type: EnquiryType = EnquiryType.GENERAL_CONTACT,
        applicant_id: UUID | None = None,
        ip_hash: str | None = None,
        commit: bool = True,
    ) -> Enquiry:
        enquiry = Enquiry(
            applicant_id=applicant_id,
            enquiry_type=enquiry_type,
            status=EnquiryStatus.NEW,
            full_name=full_name,
            email_normalized=email_normalized,
            phone=phone,
            preferred_contact_method=preferred_contact_method,
            category=category,
            message=message,
            source_page=source_page,
        )
        self._db.add(enquiry)
        self._db.flush()

        consent = ConsentRecord(
            enquiry_id=enquiry.id,
            applicant_id=applicant_id,
            purpose="PRIVACY_COLLECTION",
            policy_version=policy_version,
            consent_text_hash=consent_text_hash,
            granted=True,
            ip_hash=ip_hash,
        )
        self._db.add(consent)
        if commit:
            self._db.commit()
            self._db.refresh(enquiry)
        else:
            self._db.flush()
        return enquiry

    def list_enquiries(
        self,
        *,
        status: EnquiryStatus | None = None,
        search: str | None = None,
        applicant_id: UUID | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Enquiry]:
        query = select(Enquiry).order_by(Enquiry.created_at.desc())
        if status is not None:
            query = query.where(Enquiry.status == status)
        if applicant_id is not None:
            query = query.where(Enquiry.applicant_id == applicant_id)
        if search:
            pattern = f"%{search.strip().lower()}%"
            query = query.where(
                or_(
                    func.lower(Enquiry.full_name).like(pattern),
                    func.lower(Enquiry.email_normalized).like(pattern),
                    func.lower(Enquiry.category).like(pattern),
                )
            )
        query = query.limit(limit).offset(offset)
        return list(self._db.scalars(query).all())

    def update_status(
        self,
        enquiry: Enquiry,
        *,
        status: EnquiryStatus,
        assigned_to_user_id: UUID | None = None,
        commit: bool = True,
    ) -> Enquiry:
        enquiry.status = status
        if assigned_to_user_id is not None:
            enquiry.assigned_to_user_id = assigned_to_user_id
        enquiry.updated_at = datetime.now(UTC)
        if commit:
            self._db.commit()
            self._db.refresh(enquiry)
        else:
            self._db.flush()
        return enquiry

    def mark_converted(
        self,
        enquiry: Enquiry,
        *,
        converted_by: UUID,
        applicant_id: UUID,
        commit: bool = True,
    ) -> Enquiry:
        enquiry.status = EnquiryStatus.CONVERTED_TO_APPLICANT
        enquiry.converted_at = datetime.now(UTC)
        enquiry.converted_by = converted_by
        enquiry.applicant_id = applicant_id
        enquiry.updated_at = datetime.now(UTC)
        if commit:
            self._db.commit()
            self._db.refresh(enquiry)
        else:
            self._db.flush()
        return enquiry

    def get_or_create_applicant(
        self,
        *,
        full_name: str,
        email_normalized: str,
        phone: str | None = None,
        preferred_contact_method: str | None = None,
        preferred_timezone: str = "Australia/Melbourne",
    ) -> Applicant:
        existing = self._db.scalar(
            select(Applicant).where(Applicant.email_normalized == email_normalized)
        )
        if existing:
            return existing

        applicant = Applicant(
            full_name=full_name,
            email_normalized=email_normalized,
            phone=phone,
            preferred_contact_method=preferred_contact_method,
            preferred_timezone=preferred_timezone,
            status=ApplicantStatus.PROSPECT,
        )
        self._db.add(applicant)
        self._db.flush()
        return applicant
