from datetime import date, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.calendar.sync_service import CalendarSyncService
from app.core.exceptions import AppError
from app.db.session import get_db
from app.models.appointments import ConsultantAvailabilityRule, ConsultantBlackout
from app.models.enums import AppointmentStatus
from app.repositories.appointment_repo import AppointmentRepository
from app.schemas.appointments import (
    AdminAppointmentOverrideRequest,
    AppointmentBookingRequest,
    AppointmentCancelRequest,
    AppointmentRescheduleRequest,
    AppointmentResponse,
    AvailabilityRuleCreateRequest,
    AvailabilityRuleResponse,
    CalendarSyncTriggerResponse,
    ConsultantBlackoutCreateRequest,
    ConsultantBlackoutResponse,
    ConsultationTypeResponse,
    ExternalCalendarConnectionResponse,
    SlotSearchResponse,
)
from app.security.rate_limit import RateLimiter
from app.security.rbac import (
    AuthenticatedPrincipal,
    require_csrf,
    require_permission,
    require_staff_role,
    require_sweep_endpoints_enabled,
)
from app.services.appointment_service import AppointmentService, is_consultant_scoped
from app.services.availability_service import AvailabilityService

public_booking_router = APIRouter(prefix="/public/booking", tags=["Public Booking"])
applicant_appointments_router = APIRouter(
    prefix="/applicant/appointments", tags=["Applicant Appointments"]
)
consultant_appointments_router = APIRouter(
    prefix="/consultant",
    tags=["Consultant Appointments"],
    dependencies=[Depends(require_staff_role)],
)
admin_appointments_router = APIRouter(
    prefix="/admin/appointments",
    tags=["Admin Appointments"],
    dependencies=[Depends(require_staff_role)],
)


# ---------------------------------------------------------------------------
# Public Booking Discovery Endpoints (Unauthenticated)
# ---------------------------------------------------------------------------
@public_booking_router.get(
    "/consultation-types",
    response_model=list[ConsultationTypeResponse],
    summary="List publicly bookable consultation types",
)
def list_public_consultation_types(
    db: Annotated[Session, Depends(get_db)],
) -> list[ConsultationTypeResponse]:
    repo = AppointmentRepository(db)
    types = repo.list_public_consultation_types()
    return [ConsultationTypeResponse.model_validate(t) for t in types]


@public_booking_router.get(
    "/slots",
    response_model=SlotSearchResponse,
    summary="Search available consultation slots",
)
def get_available_slots(
    consultation_type_id: UUID,
    start_date: date,
    end_date: date,
    timezone: Annotated[str, Query()] = "Australia/Melbourne",
    consultant_user_id: UUID | None = None,
    db: Annotated[Session, Depends(get_db)] = None,  # type: ignore[assignment]
) -> SlotSearchResponse:
    service = AvailabilityService(db)
    return service.get_available_slots(
        consultation_type_id=consultation_type_id,
        start_date=start_date,
        end_date=end_date,
        applicant_timezone_str=timezone,
        consultant_user_id=consultant_user_id,
    )


# ---------------------------------------------------------------------------
# Applicant Appointment Endpoints
# ---------------------------------------------------------------------------
@applicant_appointments_router.post(
    "/book",
    response_model=AppointmentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Book a new appointment",
)
def book_appointment(
    payload: AppointmentBookingRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("appointment:manage"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> AppointmentResponse:
    RateLimiter(db).hit(("booking:user", str(principal.user.id)))
    service = AppointmentService(db)
    return service.book_appointment(payload, principal)


@applicant_appointments_router.get(
    "",
    response_model=list[AppointmentResponse],
    summary="List applicant's appointments",
)
def list_applicant_appointments(
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("appointment:read"))],
    db: Annotated[Session, Depends(get_db)],
) -> list[AppointmentResponse]:
    service = AppointmentService(db)
    return service.list_applicant_appointments(principal)


@applicant_appointments_router.get(
    "/{appointment_id}",
    response_model=AppointmentResponse,
    summary="Get appointment details",
)
def get_applicant_appointment(
    appointment_id: UUID,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("appointment:read"))],
    db: Annotated[Session, Depends(get_db)],
) -> AppointmentResponse:
    service = AppointmentService(db)
    return service.get_appointment(appointment_id, principal)


@applicant_appointments_router.post(
    "/{appointment_id}/reschedule",
    response_model=AppointmentResponse,
    summary="Reschedule an appointment (subject to 24h notice rule)",
)
def reschedule_applicant_appointment(
    appointment_id: UUID,
    payload: AppointmentRescheduleRequest,
    principal: Annotated[
        AuthenticatedPrincipal, Depends(require_permission("appointment:reschedule"))
    ],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> AppointmentResponse:
    service = AppointmentService(db)
    return service.reschedule_appointment(appointment_id, payload, principal)


@applicant_appointments_router.post(
    "/{appointment_id}/cancel",
    response_model=AppointmentResponse,
    summary="Cancel an appointment (subject to 24h notice rule)",
)
def cancel_applicant_appointment(
    appointment_id: UUID,
    payload: AppointmentCancelRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("appointment:manage"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> AppointmentResponse:
    service = AppointmentService(db)
    return service.cancel_appointment(appointment_id, payload, principal)


# ---------------------------------------------------------------------------
# Consultant Workspace Endpoints
# ---------------------------------------------------------------------------
@consultant_appointments_router.get(
    "/appointments",
    response_model=list[AppointmentResponse],
    summary="List consultant's assigned appointments",
)
def list_consultant_appointments(
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("appointment:read"))],
    db: Annotated[Session, Depends(get_db)],
) -> list[AppointmentResponse]:
    service = AppointmentService(db)
    return service.list_consultant_appointments(principal)


@consultant_appointments_router.get(
    "/availability",
    response_model=list[AvailabilityRuleResponse],
    summary="List consultant availability rules",
)
def list_consultant_availability_rules(
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("appointment:manage"))],
    db: Annotated[Session, Depends(get_db)],
) -> list[AvailabilityRuleResponse]:
    repo = AppointmentRepository(db)
    rules = repo.list_rules_for_consultant(principal.user.id)
    return [AvailabilityRuleResponse.model_validate(r) for r in rules]


@consultant_appointments_router.post(
    "/availability",
    response_model=AvailabilityRuleResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add an availability rule",
)
def create_consultant_availability_rule(
    payload: AvailabilityRuleCreateRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("appointment:manage"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> AvailabilityRuleResponse:
    repo = AppointmentRepository(db)
    rule = ConsultantAvailabilityRule(
        consultant_user_id=principal.user.id,
        iana_timezone=payload.iana_timezone,
        day_of_week=payload.day_of_week,
        local_start_time=payload.local_start_time,
        local_end_time=payload.local_end_time,
        is_active=payload.is_active,
    )
    saved = repo.create_availability_rule(rule)
    db.commit()
    db.refresh(saved)
    return AvailabilityRuleResponse.model_validate(saved)


@consultant_appointments_router.delete(
    "/availability/{rule_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an availability rule",
)
def delete_consultant_availability_rule(
    rule_id: UUID,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("appointment:manage"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> None:
    repo = AppointmentRepository(db)
    # Owner-scoped: another consultant's rule is indistinguishable from a missing one.
    if not repo.delete_availability_rule(rule_id, principal.user.id):
        raise AppError(code="NOT_FOUND", message="Availability rule not found.", status_code=404)
    db.commit()


@consultant_appointments_router.get(
    "/blackouts",
    response_model=list[ConsultantBlackoutResponse],
    summary="List consultant blackouts",
)
def list_consultant_blackouts(
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("appointment:manage"))],
    db: Annotated[Session, Depends(get_db)],
) -> list[ConsultantBlackoutResponse]:
    repo = AppointmentRepository(db)
    blackouts = repo.list_blackouts(principal.user.id)
    return [ConsultantBlackoutResponse.model_validate(b) for b in blackouts]


@consultant_appointments_router.post(
    "/blackouts",
    response_model=ConsultantBlackoutResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a consultant blackout period",
)
def create_consultant_blackout(
    payload: ConsultantBlackoutCreateRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("appointment:manage"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> ConsultantBlackoutResponse:
    repo = AppointmentRepository(db)
    blackout = ConsultantBlackout(
        consultant_user_id=principal.user.id,
        starts_at=payload.starts_at,
        ends_at=payload.ends_at,
        reason=payload.reason,
    )
    saved = repo.create_blackout(blackout)
    db.commit()
    db.refresh(saved)
    return ConsultantBlackoutResponse.model_validate(saved)


@consultant_appointments_router.delete(
    "/blackouts/{blackout_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a consultant blackout period",
)
def delete_consultant_blackout(
    blackout_id: UUID,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("appointment:manage"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> None:
    repo = AppointmentRepository(db)
    if not repo.delete_blackout(blackout_id, principal.user.id):
        raise AppError(code="NOT_FOUND", message="Blackout not found.", status_code=404)
    db.commit()


# ---------------------------------------------------------------------------
# Admin Command Center Appointment Endpoints
# ---------------------------------------------------------------------------
@admin_appointments_router.get(
    "",
    response_model=list[AppointmentResponse],
    summary="List all appointments (administrative query)",
)
def list_all_appointments(
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("appointment:read"))],
    status_filter: Annotated[AppointmentStatus | None, Query(alias="status")] = None,
    consultant_user_id: Annotated[UUID | None, Query()] = None,
    from_date: Annotated[datetime | None, Query()] = None,
    to_date: Annotated[datetime | None, Query()] = None,
    db: Annotated[Session, Depends(get_db)] = None,  # type: ignore[assignment]
) -> list[AppointmentResponse]:
    service = AppointmentService(db)
    if is_consultant_scoped(principal):
        consultant_user_id = principal.user.id
    return service.list_all_appointments(
        status=status_filter,
        consultant_user_id=consultant_user_id,
        from_date=from_date,
        to_date=to_date,
    )


@admin_appointments_router.post(
    "/{appointment_id}/override",
    response_model=AppointmentResponse,
    summary="Administrative appointment override",
)
def admin_appointment_override(
    appointment_id: UUID,
    payload: AdminAppointmentOverrideRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("appointment:manage"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> AppointmentResponse:
    service = AppointmentService(db)
    return service.admin_override(appointment_id, payload, principal)


@admin_appointments_router.get(
    "/sync-status",
    response_model=list[ExternalCalendarConnectionResponse],
    summary="Check external calendar sync statuses",
)
def get_calendar_sync_status(
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("appointment:manage"))],
    db: Annotated[Session, Depends(get_db)],
) -> list[ExternalCalendarConnectionResponse]:
    repo = AppointmentRepository(db)
    conns = repo.list_all_connections()
    return [ExternalCalendarConnectionResponse.model_validate(c) for c in conns]


@admin_appointments_router.post(
    "/sync-trigger",
    response_model=CalendarSyncTriggerResponse,
    summary="Manually trigger calendar synchronization sweep",
    dependencies=[Depends(require_sweep_endpoints_enabled)],
)
def trigger_calendar_sync(
    principal: Annotated[AuthenticatedPrincipal, Depends(require_permission("appointment:manage"))],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> CalendarSyncTriggerResponse:
    sync_svc = CalendarSyncService(db)
    synced, recreated = sync_svc.sync_all_connections()
    return CalendarSyncTriggerResponse(
        status="OK",
        synced_connections=synced,
        recreated_events=recreated,
    )
