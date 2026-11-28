import hashlib

from app.core.exceptions import AppError
from app.models.intake import Enquiry
from app.repositories.enquiry_repo import EnquiryRepository
from app.schemas.public import PublicEnquiryCreateRequest


class EnquiryService:
    """Handles public enquiry validation and persistence."""

    def __init__(self, repo: EnquiryRepository) -> None:
        self._repo = repo

    def submit_public_enquiry(self, payload: PublicEnquiryCreateRequest) -> Enquiry:
        if not payload.consent_accepted:
            raise AppError(
                code="CONSENT_REQUIRED",
                message="Privacy collection consent must be accepted before submitting.",
                status_code=400,
            )
        email_normalized = payload.email.strip().lower()
        consent_hash = hashlib.sha256(b"hamz-draft-app5-v1").hexdigest()
        return self._repo.create_with_consent(
            full_name=payload.full_name.strip(),
            email_normalized=email_normalized,
            phone=payload.phone.strip() if payload.phone else None,
            preferred_contact_method=payload.preferred_contact_method,
            category=payload.category.strip(),
            message=payload.message.strip(),
            source_page=payload.source_page,
            consent_text_hash=consent_hash,
            policy_version="draft-v1",
        )
