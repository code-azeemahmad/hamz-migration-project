import time
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.jobs.worker import BackgroundJobRunner
from app.schemas.notifications import QueueStatsResponse, WorkerSweepResponse
from app.security.rbac import (
    AuthenticatedPrincipal,
    require_csrf,
    require_roles,
    require_sweep_endpoints_enabled,
)
from app.services.notification_service import NotificationService

admin_jobs_router = APIRouter(
    prefix="/admin/jobs",
    tags=["Admin Background Jobs"],
)


@admin_jobs_router.get(
    "/status",
    response_model=QueueStatsResponse,
    summary="Get background job and notification queue metrics",
)
def get_queue_status(
    principal: Annotated[
        AuthenticatedPrincipal,
        Depends(require_roles("super_admin", "operations_staff")),
    ],
    db: Annotated[Session, Depends(get_db)],
) -> QueueStatsResponse:
    service = NotificationService(db)
    return service.get_queue_stats()


@admin_jobs_router.post(
    "/sweep",
    response_model=WorkerSweepResponse,
    summary="Trigger an on-demand worker sweep of background jobs and reminders",
    dependencies=[Depends(require_sweep_endpoints_enabled)],
)
def trigger_worker_sweep(
    principal: Annotated[
        AuthenticatedPrincipal,
        Depends(require_roles("super_admin", "operations_staff")),
    ],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
    batch_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> WorkerSweepResponse:
    start_time = time.perf_counter()
    runner = BackgroundJobRunner(db=db)
    results = runner.sweep_all(max_jobs=batch_size, max_reminders=batch_size)
    duration = time.perf_counter() - start_time

    return WorkerSweepResponse(
        status="OK",
        jobs_processed=results.get("jobs_processed", 0),
        reminders_processed=results.get("reminders_processed", 0),
        errors_count=0,
        duration_seconds=round(duration, 4),
    )
