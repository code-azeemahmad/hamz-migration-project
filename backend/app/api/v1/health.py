from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import check_db_ready, get_db
from app.schemas.health import HealthResponse, ReadinessResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def liveness() -> HealthResponse:
    settings = get_settings()
    return HealthResponse(status="ok", service="hamz-backend", environment=settings.environment)


@router.get("/ready", response_model=ReadinessResponse)
def readiness(db: Annotated[Session, Depends(get_db)]) -> ReadinessResponse:
    try:
        ready = check_db_ready(db)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Database is not ready") from exc
    if not ready:
        raise HTTPException(status_code=503, detail="Database is not ready")
    return ReadinessResponse(status="ready", database="ok")
