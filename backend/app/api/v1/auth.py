from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Request, Response
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.auth import (
    AuthMeResponse,
    AuthSessionResponse,
    CsrfBootstrapResponse,
    EmailVerificationRequest,
    LoginRequest,
    LoginResponse,
    MessageResponse,
    MfaChallengeVerifyRequest,
    MfaEnrollConfirmRequest,
    MfaEnrollConfirmResponse,
    MfaEnrollInitResponse,
    MfaRemoveRequest,
    PasswordChangeRequest,
    PasswordResetConfirmRequest,
    PasswordResetRequest,
    RegisterApplicantRequest,
    RegisterApplicantResponse,
)
from app.security.audit import AuditService
from app.security.rate_limit import RateLimiter, client_ip
from app.security.rbac import (
    AuthenticatedPrincipal,
    get_current_user,
    get_current_user_allow_pending_mfa,
    require_csrf,
    validate_csrf_bootstrap_origin,
)
from app.security.sessions import SessionService, build_session_cookie_params
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["auth"])


def _set_session_cookie(response: Response, raw_session_token: str) -> None:
    params = build_session_cookie_params()
    response.set_cookie(
        key=params["key"],
        value=raw_session_token,
        httponly=params["httponly"],
        secure=params["secure"],
        samesite=params["samesite"],  # type: ignore[arg-type]
        path=params["path"],
        max_age=params["max_age"],
    )


def _clear_session_cookie(response: Response) -> None:
    params = build_session_cookie_params()
    response.delete_cookie(
        key=params["key"],
        path=params["path"],
        httponly=params["httponly"],
        secure=params["secure"],
        samesite=params["samesite"],  # type: ignore[arg-type]
    )


@router.post("/register", response_model=RegisterApplicantResponse, status_code=201)
def register_applicant(
    payload: RegisterApplicantRequest,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
) -> RegisterApplicantResponse:
    ip_raw = request.client.host if request.client else None
    RateLimiter(db).hit(("register:ip", client_ip(request)), ("register:email", str(payload.email)))
    user, applicant, _ = AuthService(db).register_applicant(payload, ip_raw=ip_raw)
    return RegisterApplicantResponse(
        user_id=user.id,
        applicant_id=applicant.id,
        status=user.status.value,
        verification_required=True,
    )


@router.post("/verify-email", response_model=MessageResponse)
def verify_email(
    payload: EmailVerificationRequest,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
) -> MessageResponse:
    ip_raw = request.client.host if request.client else None
    RateLimiter(db).hit(("token_redeem:ip", client_ip(request)))
    AuthService(db).verify_email(raw_token=payload.token, ip_raw=ip_raw)
    return MessageResponse(message="Email verified successfully.")


@router.post("/login", response_model=LoginResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
) -> LoginResponse:
    ip_raw = request.client.host if request.client else None
    ua = request.headers.get("user-agent")
    service = AuthService(db)
    issued, mfa_required = service.login(
        email=payload.email,
        password=payload.password,
        ip_raw=ip_raw,
        user_agent=ua,
    )
    _set_session_cookie(response, issued.raw_session_token)
    return LoginResponse(
        status="MFA_REQUIRED" if mfa_required else "AUTHENTICATED",
        mfa_required=mfa_required,
        mfa_enrollment_required=mfa_required
        and service.mfa_enrollment_required(user_id=issued.record.user_id),
        csrf_token=issued.raw_csrf_token,
    )


@router.post("/csrf-bootstrap", response_model=CsrfBootstrapResponse)
def csrf_bootstrap(
    request: Request,
    response: Response,
    principal: Annotated[AuthenticatedPrincipal, Depends(get_current_user_allow_pending_mfa)],
    db: Annotated[Session, Depends(get_db)],
) -> CsrfBootstrapResponse:
    validate_csrf_bootstrap_origin(request)
    raw_csrf = SessionService(db).rotate_csrf_token(session_record=principal.session)
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, proxy-revalidate"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    AuditService(db).record(
        action="CSRF_BOOTSTRAP",
        resource_type="SESSION",
        resource_id=principal.session.id,
        outcome="ALLOW",
        actor_user_id=principal.user.id,
        actor_role=",".join(sorted(principal.roles)) or None,
        correlation_id=principal.correlation_id,
        ip_hash=principal.ip_hash,
        commit=True,
    )
    return CsrfBootstrapResponse(csrf_token=raw_csrf)


@router.post("/mfa/verify", response_model=AuthSessionResponse)
def verify_mfa_challenge(
    payload: MfaChallengeVerifyRequest,
    response: Response,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
    hamz_session: Annotated[str, Cookie()],
) -> AuthSessionResponse:
    rotated = AuthService(db).verify_mfa_challenge(
        principal=principal,
        raw_session_token=hamz_session,
        code=payload.code,
    )
    _set_session_cookie(response, rotated.raw_session_token)
    return AuthSessionResponse(
        user_id=principal.user.id,
        email=principal.user.email_normalized,
        full_name=principal.user.full_name,
        roles=sorted(principal.roles),
        permissions=sorted(principal.permissions),
        applicant_id=principal.applicant_id,
        mfa_enabled=principal.user.mfa_enabled,
        mfa_verified=rotated.record.mfa_verified,
        csrf_token=rotated.raw_csrf_token,
    )


@router.get("/me", response_model=AuthMeResponse)
def get_me(
    principal: Annotated[AuthenticatedPrincipal, Depends(get_current_user)],
) -> AuthMeResponse:
    return AuthMeResponse(
        user_id=principal.user.id,
        email=principal.user.email_normalized,
        full_name=principal.user.full_name,
        roles=sorted(principal.roles),
        permissions=sorted(principal.permissions),
        applicant_id=principal.applicant_id,
        mfa_enabled=principal.user.mfa_enabled,
        mfa_verified=principal.session.mfa_verified,
    )


@router.post("/refresh", response_model=AuthSessionResponse)
def refresh_session(
    response: Response,
    principal: Annotated[AuthenticatedPrincipal, Depends(get_current_user)],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
    hamz_session: Annotated[str, Cookie()],
) -> AuthSessionResponse:
    rotated = AuthService(db).refresh_session(
        principal=principal,
        raw_session_token=hamz_session,
    )
    _set_session_cookie(response, rotated.raw_session_token)
    return AuthSessionResponse(
        user_id=principal.user.id,
        email=principal.user.email_normalized,
        full_name=principal.user.full_name,
        roles=sorted(principal.roles),
        permissions=sorted(principal.permissions),
        applicant_id=principal.applicant_id,
        mfa_enabled=principal.user.mfa_enabled,
        mfa_verified=rotated.record.mfa_verified,
        csrf_token=rotated.raw_csrf_token,
    )


@router.post("/logout", response_model=MessageResponse)
def logout(
    response: Response,
    principal: Annotated[AuthenticatedPrincipal, Depends(get_current_user_allow_pending_mfa)],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
    hamz_session: Annotated[str, Cookie()],
) -> MessageResponse:
    AuthService(db).logout(principal=principal, raw_session_token=hamz_session)
    _clear_session_cookie(response)
    return MessageResponse(message="Logged out successfully.")


@router.post("/sessions/revoke-all", response_model=MessageResponse)
def revoke_all_sessions(
    response: Response,
    principal: Annotated[AuthenticatedPrincipal, Depends(get_current_user)],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> MessageResponse:
    AuthService(db).revoke_all_sessions(principal=principal)
    _clear_session_cookie(response)
    return MessageResponse(message="All sessions revoked.")


@router.post("/password-reset/request", response_model=MessageResponse)
def request_password_reset(
    payload: PasswordResetRequest,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
) -> MessageResponse:
    ip_raw = request.client.host if request.client else None
    RateLimiter(db).hit(
        ("password_reset:ip", client_ip(request)),
        ("password_reset:email", str(payload.email)),
    )
    AuthService(db).request_password_reset(email=payload.email, ip_raw=ip_raw)
    return MessageResponse(
        message="If an account matches that email, a password reset link has been queued."
    )


@router.post("/password-reset/confirm", response_model=MessageResponse)
def confirm_password_reset(
    payload: PasswordResetConfirmRequest,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
) -> MessageResponse:
    ip_raw = request.client.host if request.client else None
    RateLimiter(db).hit(("token_redeem:ip", client_ip(request)))
    AuthService(db).confirm_password_reset(
        raw_token=payload.token,
        new_password=payload.new_password,
        ip_raw=ip_raw,
    )
    return MessageResponse(message="Password has been reset successfully.")


@router.post("/password/change", response_model=AuthSessionResponse)
def change_password(
    payload: PasswordChangeRequest,
    response: Response,
    principal: Annotated[AuthenticatedPrincipal, Depends(get_current_user)],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
    hamz_session: Annotated[str, Cookie()],
) -> AuthSessionResponse:
    new_session = AuthService(db).change_password(
        principal=principal,
        raw_session_token=hamz_session,
        current_password=payload.current_password,
        new_password=payload.new_password,
    )
    _set_session_cookie(response, new_session.raw_session_token)
    return AuthSessionResponse(
        user_id=principal.user.id,
        email=principal.user.email_normalized,
        full_name=principal.user.full_name,
        roles=sorted(principal.roles),
        permissions=sorted(principal.permissions),
        applicant_id=principal.applicant_id,
        mfa_enabled=principal.user.mfa_enabled,
        mfa_verified=new_session.record.mfa_verified,
        csrf_token=new_session.raw_csrf_token,
    )


@router.post("/mfa/enroll", response_model=MfaEnrollInitResponse)
def enroll_mfa_begin(
    principal: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> MfaEnrollInitResponse:
    init = AuthService(db).enroll_mfa_begin(principal=principal)
    return MfaEnrollInitResponse(
        provisioning_uri=init.provisioning_uri,
        secret_base32=init.secret_base32,
    )


@router.post("/mfa/confirm", response_model=MfaEnrollConfirmResponse)
def enroll_mfa_confirm(
    payload: MfaEnrollConfirmRequest,
    response: Response,
    principal: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
    hamz_session: Annotated[str, Cookie()],
) -> MfaEnrollConfirmResponse:
    recovery_codes, rotated = AuthService(db).enroll_mfa_confirm(
        principal=principal,
        raw_session_token=hamz_session,
        code=payload.code,
    )
    _set_session_cookie(response, rotated.raw_session_token)
    return MfaEnrollConfirmResponse(
        mfa_enabled=True,
        recovery_codes=recovery_codes,
        csrf_token=rotated.raw_csrf_token,
    )


@router.post("/mfa/remove", response_model=MessageResponse)
def remove_mfa(
    payload: MfaRemoveRequest,
    principal: Annotated[AuthenticatedPrincipal, Depends(get_current_user)],
    _: Annotated[AuthenticatedPrincipal, Depends(require_csrf)],
    db: Annotated[Session, Depends(get_db)],
) -> MessageResponse:
    AuthService(db).remove_mfa(principal=principal, current_password=payload.current_password)
    return MessageResponse(message="MFA removed successfully.")
