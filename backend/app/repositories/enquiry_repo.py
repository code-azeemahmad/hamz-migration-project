from sqlalchemy.orm import Session

from app.models.enums import EnquiryStatus, EnquiryType
from app.models.intake import ConsentRecord, Enquiry


class EnquiryRepository:
    """Data-access operations for public enquiries and consent records."""

    def __init__(self, db: Session) -> None:
        self._db = db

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
    ) -> Enquiry:
        enquiry = Enquiry(
            enquiry_type=EnquiryType.GENERAL_CONTACT,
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
            purpose="PRIVACY_COLLECTION",
            policy_version=policy_version,
            consent_text_hash=consent_text_hash,
            granted=True,
        )
        self._db.add(consent)
        self._db.commit()
        self._db.refresh(enquiry)
        return enquiry
