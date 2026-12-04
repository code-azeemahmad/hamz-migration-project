from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.db.locking import acquire_advisory_xact_lock, get_intake_duplicate_lock_key
from app.models.enums import EnquiryStatus, EnquiryType
from app.models.intake import Assessment, Enquiry
from app.repositories.enquiry_repo import EnquiryRepository
from app.schemas.intake import (
    EnquiryCreateRequest,
    EnquiryStatusUpdateRequest,
)
from app.schemas.public import (
    ASSESSMENT_AREA_CATEGORY,
    PublicAssessmentCreateRequest,
    PublicEnquiryCreateRequest,
)
from app.security.audit import AuditService
from app.security.rbac import AuthenticatedPrincipal


class EnquiryService:
    """Handles public and applicant enquiry validation, persistence, and status changes."""

    def __init__(
        self, db: Session | EnquiryRepository, repo: EnquiryRepository | None = None
    ) -> None:
        if isinstance(db, EnquiryRepository):
            self._repo = db
            self._db = db._db
        else:
            self._db = db
            self._repo = repo or EnquiryRepository(db)
        self._audit = AuditService(self._db)

    def submit_public_enquiry(
        self,
        payload: PublicEnquiryCreateRequest,
        ip_hash: str | None = None,
    ) -> Enquiry:
        if not payload.consent_accepted:
            raise AppError(
                code="CONSENT_REQUIRED",
                message="Privacy collection consent must be accepted before submitting.",
                status_code=400,
            )
        email_normalized = payload.email.strip().lower()
        category = payload.category.strip()

        # Concurrency protection: acquire transaction-level advisory lock on duplicate key
        lock_key = get_intake_duplicate_lock_key(email_normalized, category)
        acquire_advisory_xact_lock(self._db, lock_key)

        if self._repo.check_recent_duplicate(
            email_normalized=email_normalized,
            category=category,
            window_minutes=10,
        ):
            raise AppError(
                code="DUPLICATE_ENQUIRY",
                message="An enquiry for this category was recently submitted.",
                status_code=409,
            )

        consent_hash = "hamz-draft-app5-v1-hash"
        try:
            enquiry = self._repo.create_with_consent(
                full_name=payload.full_name.strip(),
                email_normalized=email_normalized,
                phone=payload.phone.strip() if payload.phone else None,
                preferred_contact_method=payload.preferred_contact_method,
                category=category,
                message=payload.message.strip(),
                source_page=payload.source_page,
                consent_text_hash=consent_hash,
                policy_version="draft-v1",
                enquiry_type=EnquiryType.GENERAL_CONTACT,
                ip_hash=ip_hash,
                commit=False,
            )

            self._audit.record(
                action="ENQUIRY_CREATED",
                resource_type="ENQUIRY",
                resource_id=enquiry.id,
                outcome="SUCCESS",
                ip_hash=ip_hash,
                metadata={"category": enquiry.category, "enquiry_type": enquiry.enquiry_type.value},
                commit=False,
            )
            self._db.commit()
            self._db.refresh(enquiry)
            return enquiry
        except Exception:
            self._db.rollback()
            raise

    ASSESSMENT_SCHEMA_VERSION = "v1"

    def submit_public_assessment(
        self,
        payload: PublicAssessmentCreateRequest,
        ip_hash: str | None = None,
    ) -> tuple[Enquiry, Assessment]:
        """Store a Smart Assessment as a SMART_ASSESSMENT enquiry plus its guided answers.

        No eligibility outcome is calculated: the answers are queued for human review.
        """
        if not payload.consent_accepted:
            raise AppError(
                code="CONSENT_REQUIRED",
                message="Privacy collection consent must be accepted before submitting.",
                status_code=400,
            )
        if not payload.eligibility_disclaimer_acknowledged:
            raise AppError(
                code="DISCLAIMER_REQUIRED",
                message="Please acknowledge that this is not an automated eligibility outcome.",
                status_code=400,
            )
        email_normalized = payload.email.strip().lower()
        category = ASSESSMENT_AREA_CATEGORY[payload.area_of_interest]
        answers = payload.answers.model_dump(exclude_none=True)
        for key in ("occupation_field", "additional_notes"):
            if key in answers:
                answers[key] = answers[key].strip()
                if not answers[key]:
                    del answers[key]

        lock_key = get_intake_duplicate_lock_key(email_normalized, category)
        acquire_advisory_xact_lock(self._db, lock_key)
        if self._repo.check_recent_duplicate(
            email_normalized=email_normalized,
            category=category,
            window_minutes=10,
        ):
            raise AppError(
                code="DUPLICATE_ENQUIRY",
                message="An assessment for this area was recently submitted.",
                status_code=409,
            )

        location = (
            "in Australia" if payload.location_status == "in_australia" else "outside Australia"
        )
        summary = f"Smart Assessment: {category} (currently {location})."
        if answers.get("additional_notes"):
            summary = f"{summary}\n\n{answers['additional_notes']}"

        try:
            enquiry = self._repo.create_with_consent(
                full_name=payload.full_name.strip(),
                email_normalized=email_normalized,
                phone=payload.phone.strip() if payload.phone else None,
                preferred_contact_method=payload.preferred_contact_method,
                category=category,
                message=summary,
                source_page=payload.source_page,
                consent_text_hash="hamz-draft-app5-v1-hash",
                policy_version="draft-v1",
                enquiry_type=EnquiryType.SMART_ASSESSMENT,
                ip_hash=ip_hash,
                commit=False,
            )
            assessment = Assessment(
                enquiry_id=enquiry.id,
                area_of_interest=payload.area_of_interest,
                location_status=payload.location_status,
                schema_version=self.ASSESSMENT_SCHEMA_VERSION,
                answers_json=answers,
            )
            self._db.add(assessment)
            self._db.flush()
            self._audit.record(
                action="ENQUIRY_CREATED",
                resource_type="ENQUIRY",
                resource_id=enquiry.id,
                outcome="SUCCESS",
                ip_hash=ip_hash,
                metadata={
                    "category": enquiry.category,
                    "enquiry_type": enquiry.enquiry_type.value,
                    "assessment_id": str(assessment.id),
                },
                commit=False,
            )
            self._db.commit()
            self._db.refresh(enquiry)
            self._db.refresh(assessment)
            return enquiry, assessment
        except Exception:
            self._db.rollback()
            raise

    def get_assessment_for_enquiry(self, enquiry_id: UUID) -> Assessment:
        self.get_enquiry(enquiry_id)
        assessment = self._db.scalar(select(Assessment).where(Assessment.enquiry_id == enquiry_id))
        if assessment is None:
            raise AppError(
                code="ASSESSMENT_NOT_FOUND",
                message="This enquiry has no assessment answers.",
                status_code=404,
            )
        return assessment

    def submit_applicant_enquiry(
        self,
        payload: EnquiryCreateRequest,
        principal: AuthenticatedPrincipal,
    ) -> Enquiry:
        if not payload.consent_accepted:
            raise AppError(
                code="CONSENT_REQUIRED",
                message="Privacy collection consent must be accepted before submitting.",
                status_code=400,
            )
        email_normalized = payload.email.strip().lower()
        category = payload.category.strip()

        # Concurrency protection: acquire transaction-level advisory lock on duplicate key
        lock_key = get_intake_duplicate_lock_key(email_normalized, category)
        acquire_advisory_xact_lock(self._db, lock_key)

        if self._repo.check_recent_duplicate(
            email_normalized=email_normalized,
            category=category,
            window_minutes=10,
        ):
            raise AppError(
                code="DUPLICATE_ENQUIRY",
                message="An enquiry for this category was recently submitted.",
                status_code=409,
            )

        try:
            applicant_id = principal.applicant_id
            if applicant_id is None:
                applicant = self._repo.get_or_create_applicant(
                    full_name=payload.full_name.strip(),
                    email_normalized=email_normalized,
                    phone=payload.phone.strip() if payload.phone else None,
                    preferred_contact_method=payload.preferred_contact_method,
                )
                applicant_id = applicant.id

            consent_hash = "hamz-draft-app5-v1-hash"
            enquiry = self._repo.create_with_consent(
                full_name=payload.full_name.strip(),
                email_normalized=email_normalized,
                phone=payload.phone.strip() if payload.phone else None,
                preferred_contact_method=payload.preferred_contact_method,
                category=category,
                message=payload.message.strip(),
                source_page=payload.source_page,
                consent_text_hash=consent_hash,
                policy_version="draft-v1",
                enquiry_type=payload.enquiry_type,
                applicant_id=applicant_id,
                ip_hash=principal.ip_hash,
                commit=False,
            )

            self._audit.record(
                action="ENQUIRY_CREATED",
                resource_type="ENQUIRY",
                resource_id=enquiry.id,
                outcome="SUCCESS",
                actor_user_id=principal.user.id,
                actor_role=",".join(sorted(principal.roles)) or None,
                correlation_id=principal.correlation_id,
                ip_hash=principal.ip_hash,
                metadata={"category": enquiry.category, "applicant_id": str(applicant_id)},
                commit=False,
            )
            self._db.commit()
            self._db.refresh(enquiry)
            return enquiry
        except Exception:
            self._db.rollback()
            raise

    def get_enquiry(self, enquiry_id: UUID) -> Enquiry:
        enquiry = self._repo.get_by_id(enquiry_id)
        if not enquiry:
            raise AppError(code="ENQUIRY_NOT_FOUND", message="Enquiry not found.", status_code=404)
        return enquiry

    def list_enquiries_for_admin(
        self,
        *,
        status: EnquiryStatus | None = None,
        search: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Enquiry]:
        return self._repo.list_enquiries(
            status=status,
            search=search,
            limit=limit,
            offset=offset,
        )

    def list_enquiries_for_applicant(self, principal: AuthenticatedPrincipal) -> list[Enquiry]:
        if principal.applicant_id is None:
            return []
        return self._repo.list_enquiries(
            applicant_id=principal.applicant_id,
            limit=100,
            offset=0,
        )

    def update_enquiry_status(
        self,
        enquiry_id: UUID,
        payload: EnquiryStatusUpdateRequest,
        principal: AuthenticatedPrincipal,
    ) -> Enquiry:
        enquiry = self.get_enquiry(enquiry_id)
        old_status = enquiry.status.value

        try:
            updated = self._repo.update_status(
                enquiry,
                status=payload.status,
                assigned_to_user_id=payload.assigned_to_user_id,
                commit=False,
            )

            assigned_id = str(payload.assigned_to_user_id) if payload.assigned_to_user_id else None
            self._audit.record(
                action="ENQUIRY_STATUS_CHANGED",
                resource_type="ENQUIRY",
                resource_id=enquiry.id,
                outcome="SUCCESS",
                actor_user_id=principal.user.id,
                actor_role=",".join(sorted(principal.roles)) or None,
                correlation_id=principal.correlation_id,
                ip_hash=principal.ip_hash,
                metadata={
                    "from_status": old_status,
                    "to_status": payload.status.value,
                    "assigned_to_user_id": assigned_id,
                },
                commit=False,
            )
            self._db.commit()
            self._db.refresh(updated)
            return updated
        except Exception:
            self._db.rollback()
            raise
