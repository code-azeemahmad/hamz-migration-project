import zoneinfo
from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.models.appointments import (
    ExternalCalendarConnection,
)
from app.models.enums import AppointmentStatus, UserStatus
from app.models.identity import Role, User, UserRole
from app.repositories.appointment_repo import AppointmentRepository
from app.schemas.appointments import ConsultationTypeResponse, SlotSearchResponse, TimeSlot


def validate_iana_timezone(tz_name: str) -> zoneinfo.ZoneInfo:
    """Validate IANA timezone name and return ZoneInfo instance or raise 400 AppError."""
    try:
        return zoneinfo.ZoneInfo(tz_name)
    except Exception as exc:
        raise AppError(
            code="INVALID_TIMEZONE",
            message=f"'{tz_name}' is not a valid IANA timezone.",
            status_code=400,
        ) from exc


def is_calendar_sync_fresh(
    connections: list[ExternalCalendarConnection],
    *,
    now: datetime | None = None,
    stale_minutes: int | None = None,
) -> bool:
    """Fail-closed check: returns False if any connection is not ACTIVE or is stale."""
    if not connections:
        return True  # If no external calendar connected, local availability applies
    current = now or datetime.now(UTC)
    max_age = timedelta(minutes=stale_minutes or get_settings().calendar_sync_stale_minutes)
    for conn in connections:
        if conn.provider != "GOOGLE_CALENDAR":
            return False
        if conn.sync_status != "ACTIVE":
            return False
        if conn.consecutive_failures >= 3:
            return False
        if conn.last_synced_at is None or (current - conn.last_synced_at > max_age):
            return False
    return True


class AvailabilityService:
    """Calculates available appointment slots with timezone, buffer, and fail-closed sync."""

    def __init__(
        self,
        db: Session,
        repo: AppointmentRepository | None = None,
        min_notice_hours: int | None = None,
    ) -> None:
        self._db = db
        self._repo = repo or AppointmentRepository(db)
        self._min_notice_hours = (
            min_notice_hours
            if min_notice_hours is not None
            else get_settings().min_booking_notice_hours
        )

    def list_consultant_users(self) -> list[User]:
        """List active users who hold the consultant role.

        Must match the booking rule (``AppointmentService._validate_consultant_for_booking``):
        a suspended or deactivated consultant is never offered (DEF-BOOK-03).
        """
        stmt = (
            select(User)
            .join(UserRole, UserRole.user_id == User.id)
            .join(Role, Role.id == UserRole.role_id)
            .where(Role.code == "consultant", User.status == UserStatus.ACTIVE)
            .order_by(User.full_name.asc())
        )
        return list(self._db.scalars(stmt).all())

    def get_available_slots(
        self,
        *,
        consultation_type_id: UUID,
        start_date: date,
        end_date: date,
        applicant_timezone_str: str = "Australia/Melbourne",
        consultant_user_id: UUID | None = None,
        now: datetime | None = None,
        min_notice_hours: int | None = None,
    ) -> SlotSearchResponse:
        current_time = now or datetime.now(UTC)
        app_tz = validate_iana_timezone(applicant_timezone_str)

        consultation_type = self._repo.get_consultation_type(consultation_type_id)
        if not consultation_type or not consultation_type.is_active:
            raise AppError(
                code="CONSULTATION_TYPE_NOT_FOUND",
                message="Consultation type not found or inactive.",
                status_code=404,
            )

        if end_date < start_date:
            raise AppError(
                code="INVALID_DATE_RANGE",
                message="end_date must be greater than or equal to start_date.",
                status_code=400,
            )

        # Restrict date range to reasonable bounds (max 60 days)
        if (end_date - start_date).days > 60:
            raise AppError(
                code="DATE_RANGE_TOO_LARGE",
                message="Slot search window cannot exceed 60 days.",
                status_code=400,
            )

        candidate_consultants: list[User]
        if consultant_user_id:
            user = self._db.get(User, consultant_user_id)
            if not user or user.status != UserStatus.ACTIVE:
                raise AppError(
                    code="CONSULTANT_NOT_FOUND",
                    message="Specified consultant not found.",
                    status_code=404,
                )
            candidate_consultants = [user]
        else:
            candidate_consultants = self.list_consultant_users()

        duration = timedelta(minutes=consultation_type.duration_minutes)
        buf_before = timedelta(minutes=consultation_type.buffer_before_minutes)
        buf_after = timedelta(minutes=consultation_type.buffer_after_minutes)
        effective_notice = self._min_notice_hours if min_notice_hours is None else min_notice_hours
        min_notice = timedelta(hours=effective_notice)

        all_slots: list[TimeSlot] = []

        for consultant in candidate_consultants:
            # 1. Fail-closed check: Verify external calendar sync freshness
            connections = self._repo.list_active_connections(consultant.id)
            if connections and not is_calendar_sync_fresh(connections, now=current_time):
                # Consultant is excluded from public bookings due to stale or failing sync
                continue

            # 2. Load consultant's availability rules
            rules = self._repo.list_rules_for_consultant(consultant.id, active_only=True)
            if not rules:
                continue

            # 3. Load busy blocks, existing appointments, and blackouts across the window
            # Define window in UTC
            # Convert start_date 00:00 to end_date 23:59:59 in UTC (with safety margin)
            window_start_utc = datetime(
                start_date.year, start_date.month, start_date.day, 0, 0, 0, tzinfo=UTC
            ) - timedelta(days=1)
            window_end_utc = datetime(
                end_date.year, end_date.month, end_date.day, 23, 59, 59, tzinfo=UTC
            ) + timedelta(days=1)

            existing_appts = self._repo.list_appointments_in_window(
                consultant.id,
                window_start_utc,
                window_end_utc,
                statuses=[AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED],
            )
            blackouts = self._repo.list_blackouts(
                consultant.id,
                starts_after=window_start_utc,
                ends_before=window_end_utc,
            )
            busy_blocks = self._repo.list_busy_blocks(
                consultant.id,
                window_start_utc,
                window_end_utc,
            )

            # Build list of unavailable/blocked intervals: (block_start_utc, block_end_utc)
            blocked_intervals: list[tuple[datetime, datetime]] = []
            for appt in existing_appts:
                # Use effective window which already includes buffers
                eff_start = appt.effective_starts_at or (
                    appt.starts_at - timedelta(minutes=appt.buffer_before_minutes)
                )
                eff_end = appt.effective_ends_at or (
                    appt.ends_at + timedelta(minutes=appt.buffer_after_minutes)
                )
                blocked_intervals.append((eff_start, eff_end))

            for bo in blackouts:
                blocked_intervals.append((bo.starts_at, bo.ends_at))

            for bb in busy_blocks:
                blocked_intervals.append((bb.starts_at, bb.ends_at))

            # 4. Generate candidate slots per day
            curr_date = start_date
            while curr_date <= end_date:
                # Day of week in Python: Monday=0, Sunday=6
                dow = curr_date.weekday()
                day_rules = [r for r in rules if r.day_of_week == dow]

                for rule in day_rules:
                    rule_tz = validate_iana_timezone(rule.iana_timezone)
                    # Construct local start and end datetime on curr_date in rule's timezone
                    local_dt_start = datetime(
                        curr_date.year,
                        curr_date.month,
                        curr_date.day,
                        rule.local_start_time.hour,
                        rule.local_start_time.minute,
                        rule.local_start_time.second,
                        tzinfo=rule_tz,
                    )
                    local_dt_end = datetime(
                        curr_date.year,
                        curr_date.month,
                        curr_date.day,
                        rule.local_end_time.hour,
                        rule.local_end_time.minute,
                        rule.local_end_time.second,
                        tzinfo=rule_tz,
                    )

                    # Convert local working period to UTC
                    work_start_utc = local_dt_start.astimezone(UTC)
                    work_end_utc = local_dt_end.astimezone(UTC)

                    # Generate slots starting from work_start_utc
                    slot_start = work_start_utc
                    while slot_start + duration <= work_end_utc:
                        slot_end = slot_start + duration

                        # Proposed effective window including buffers
                        req_start = slot_start - buf_before
                        req_end = slot_end + buf_after

                        # Buffer check: does required effective window fit inside working hours?
                        # Note: pre-buffer must be >= work_start_utc, post-buffer <= work_end_utc
                        if req_start < work_start_utc or req_end > work_end_utc:
                            slot_start += duration
                            continue

                        # Minimum notice check
                        if slot_start < current_time + min_notice:
                            slot_start += duration
                            continue

                        # Conflict check with blocked intervals
                        is_conflict = False
                        for b_start, b_end in blocked_intervals:
                            # Overlap check between [req_start, req_end) and [b_start, b_end)
                            if req_start < b_end and req_end > b_start:
                                is_conflict = True
                                break

                        if not is_conflict:
                            # Format in applicant's timezone
                            local_app_start = slot_start.astimezone(app_tz)
                            local_app_end = slot_end.astimezone(app_tz)
                            all_slots.append(
                                TimeSlot(
                                    consultant_user_id=consultant.id,
                                    consultant_name=consultant.full_name,
                                    starts_at=slot_start,
                                    ends_at=slot_end,
                                    local_starts_at=local_app_start.isoformat(),
                                    local_ends_at=local_app_end.isoformat(),
                                    duration_minutes=consultation_type.duration_minutes,
                                )
                            )

                        slot_start += duration

                curr_date += timedelta(days=1)

        # Sort slots by start time
        all_slots.sort(key=lambda s: (s.starts_at, s.consultant_user_id))

        return SlotSearchResponse(
            timezone=applicant_timezone_str,
            consultation_type=ConsultationTypeResponse.model_validate(consultation_type),
            slots=all_slots,
        )
