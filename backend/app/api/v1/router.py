from fastapi import APIRouter

from app.api.v1.appointments import (
    admin_appointments_router,
    applicant_appointments_router,
    consultant_appointments_router,
    public_booking_router,
)
from app.api.v1.auth import router as auth_router
from app.api.v1.cases import admin_cases_router, applicant_cases_router
from app.api.v1.documents import admin_documents_router, applicant_documents_router
from app.api.v1.enquiries import admin_enquiries_router, applicant_enquiries_router
from app.api.v1.health import router as health_router
from app.api.v1.jobs import admin_jobs_router
from app.api.v1.messages import admin_messages_router, applicant_messages_router
from app.api.v1.notifications import applicant_notifications_router
from app.api.v1.protected import router as protected_router
from app.api.v1.public import router as public_router

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(health_router)
api_v1_router.include_router(public_router)
api_v1_router.include_router(auth_router)
api_v1_router.include_router(protected_router)

# WP10 Intake & Case Management Routers
api_v1_router.include_router(applicant_enquiries_router)
api_v1_router.include_router(admin_enquiries_router)
api_v1_router.include_router(applicant_cases_router)
api_v1_router.include_router(admin_cases_router)

# WP11 Document Management Routers
api_v1_router.include_router(applicant_documents_router)
api_v1_router.include_router(admin_documents_router)

# WP12 Appointment Scheduling & Calendar Routers
api_v1_router.include_router(public_booking_router)
api_v1_router.include_router(applicant_appointments_router)
api_v1_router.include_router(consultant_appointments_router)
api_v1_router.include_router(admin_appointments_router)

# WP13 Communications & Background Jobs Routers
api_v1_router.include_router(applicant_notifications_router)
api_v1_router.include_router(admin_jobs_router)

# WP16 Client-staff messaging
api_v1_router.include_router(applicant_messages_router)
api_v1_router.include_router(admin_messages_router)
