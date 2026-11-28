from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.appointments import ConsultationType, ExternalCalendarConnection


class AppointmentRepository:
    """Data-access operations for consultation types and calendar connections."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def list_public_consultation_types(self) -> list[ConsultationType]:
        stmt = (
            select(ConsultationType)
            .where(
                ConsultationType.is_active.is_(True),
                ConsultationType.is_publicly_bookable.is_(True),
            )
            .order_by(ConsultationType.duration_minutes.asc())
        )
        return list(self._db.scalars(stmt).all())

    def list_active_connections(self, consultant_user_id) -> list[ExternalCalendarConnection]:
        stmt = select(ExternalCalendarConnection).where(
            ExternalCalendarConnection.consultant_user_id == consultant_user_id,
            ExternalCalendarConnection.provider == "GOOGLE_CALENDAR",
        )
        return list(self._db.scalars(stmt).all())
