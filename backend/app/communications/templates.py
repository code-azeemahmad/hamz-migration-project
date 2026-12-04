"""HAMZ Migration Email Template Engine.

Provides plain-text and responsive HTML templates for transactional notifications:
- APPOINTMENT_CONFIRMATION
- APPOINTMENT_RESCHEDULED
- APPOINTMENT_CANCELLED
- APPOINTMENT_REMINDER_24H
- AUTH_VERIFICATION
- AUTH_PASSWORD_RESET
- DOCUMENT_REQUESTED
- NEW_MESSAGE

Enforces data minimization and strict HTML escaping to mitigate injection risks.
"""

import html
from typing import Any
from urllib.parse import urlsplit

from app.core.business import BUSINESS_OFFICE_ADDRESS
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.urls import build_public_url

BRAND_NAVY = "#0f172a"
BRAND_GOLD = "#b45309"
BRAND_BG = "#f8fafc"
BRAND_BORDER = "#e2e8f0"
FOOTER_DISCLAIMER = (
    "This is an automated operational notification from HAMZ Migration "
    f"({BUSINESS_OFFICE_ADDRESS}). "
    "This message is for operational communication and does not constitute formal legal or "
    "migration advice. Please do not reply directly to this automated email."
)

ALLOWED_URL_SCHEMES = frozenset({"http", "https"})


def validate_email_url(url: Any, field_name: str = "url") -> str:
    """Validate that a URL is an absolute HTTP/HTTPS URL and free of malicious schemes.

    Raises AppError(code="INVALID_URL_SCHEME") if invalid, malformed, or using an unauthorized scheme.
    """
    if not isinstance(url, str):
        raise AppError(
            code="INVALID_URL_SCHEME",
            message=f"URL for '{field_name}' must be a string, got {type(url).__name__}.",
            status_code=400,
        )

    stripped = url.strip()
    if not stripped:
        raise AppError(
            code="INVALID_URL_SCHEME",
            message=f"URL for '{field_name}' cannot be empty.",
            status_code=400,
        )

    if any(ord(c) < 32 or ord(c) == 127 for c in stripped):
        raise AppError(
            code="INVALID_URL_SCHEME",
            message=f"URL for '{field_name}' contains illegal control characters.",
            status_code=400,
        )

    try:
        parts = urlsplit(stripped)
    except Exception as exc:
        raise AppError(
            code="INVALID_URL_SCHEME",
            message=f"Malformed URL for '{field_name}': {exc}",
            status_code=400,
        ) from exc

    scheme = parts.scheme.lower()
    if scheme not in ALLOWED_URL_SCHEMES:
        raise AppError(
            code="INVALID_URL_SCHEME",
            message=f"Unauthorized URL scheme '{scheme}' for '{field_name}'. Only HTTP and HTTPS are permitted.",
            status_code=400,
        )

    if not parts.netloc:
        raise AppError(
            code="INVALID_URL_SCHEME",
            message=f"URL for '{field_name}' must be an absolute URL with a host/domain.",
            status_code=400,
        )

    # WP14B SEC-02: plain HTTP links are tolerated only for local/test development.
    if scheme != "https" and get_settings().is_deployed_environment:
        raise AppError(
            code="INVALID_URL_SCHEME",
            message=f"URL for '{field_name}' must use HTTPS outside local/test environments.",
            status_code=400,
        )

    return stripped


def _escape_context(context: dict[str, Any]) -> dict[str, Any]:
    """Recursively HTML-escape string values in the context dictionary."""
    escaped: dict[str, Any] = {}
    for key, val in context.items():
        if isinstance(val, str):
            escaped[key] = html.escape(val)
        elif isinstance(val, dict):
            escaped[key] = _escape_context(val)
        else:
            escaped[key] = val
    return escaped


def _render_html_shell(title: str, body_content_html: str) -> str:
    """Wrap content in responsive HAMZ-branded email HTML structure."""
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{html.escape(title)}</title>
  <style>
    body {{
      margin: 0;
      padding: 0;
      background-color: {BRAND_BG};
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #334155;
      line-height: 1.6;
    }}
    .wrapper {{
      width: 100%;
      background-color: {BRAND_BG};
      padding: 30px 15px;
      box-sizing: border-box;
    }}
    .container {{
      max-width: 580px;
      margin: 0 auto;
      background-color: #ffffff;
      border: 1px solid {BRAND_BORDER};
      border-radius: 8px;
      overflow: hidden;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
    }}
    .header {{
      background-color: {BRAND_NAVY};
      padding: 24px 32px;
      border-bottom: 3px solid {BRAND_GOLD};
    }}
    .header-title {{
      margin: 0;
      color: #ffffff;
      font-size: 20px;
      font-weight: 600;
      letter-spacing: 0.5px;
    }}
    .header-sub {{
      margin: 4px 0 0 0;
      color: #94a3b8;
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 1px;
    }}
    .content {{
      padding: 32px;
    }}
    .greeting {{
      font-size: 16px;
      font-weight: 600;
      color: {BRAND_NAVY};
      margin-top: 0;
      margin-bottom: 16px;
    }}
    .detail-card {{
      background-color: #f1f5f9;
      border-left: 4px solid {BRAND_GOLD};
      padding: 16px 20px;
      margin: 20px 0;
      border-radius: 4px;
      font-size: 14px;
    }}
    .detail-card p {{
      margin: 6px 0;
    }}
    .btn {{
      display: inline-block;
      background-color: {BRAND_NAVY};
      color: #ffffff !important;
      padding: 12px 24px;
      font-size: 14px;
      font-weight: 600;
      text-decoration: none;
      border-radius: 6px;
      margin: 20px 0 10px 0;
    }}
    .notice {{
      font-size: 12px;
      color: #64748b;
      margin-top: 24px;
      border-top: 1px solid {BRAND_BORDER};
      padding-top: 16px;
    }}
    .footer {{
      padding: 20px 32px 30px;
      font-size: 11px;
      color: #94a3b8;
      line-height: 1.5;
      text-align: center;
    }}
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="container">
      <div class="header">
        <h1 class="header-title">HAMZ Migration</h1>
        <p class="header-sub">Australian Immigration &amp; Education Practice</p>
      </div>
      <div class="content">
        {body_content_html}
      </div>
      <div class="footer">
        <p>{html.escape(FOOTER_DISCLAIMER)}</p>
      </div>
    </div>
  </div>
</body>
</html>"""


class EmailTemplateEngine:
    """Renders plain text and responsive HTML for HAMZ transactional emails."""

    @classmethod
    def render(cls, template_code: str, raw_context: dict[str, Any]) -> tuple[str, str, str]:
        """Render template.

        Returns (subject, text_body, html_body).
        Raises AppError if template_code is unknown.
        """
        ctx_esc = _escape_context(raw_context)

        if template_code == "APPOINTMENT_CONFIRMATION":
            return cls._render_appointment_confirmation(raw_context, ctx_esc)
        if template_code == "APPOINTMENT_RESCHEDULED":
            return cls._render_appointment_rescheduled(raw_context, ctx_esc)
        if template_code == "APPOINTMENT_CANCELLED":
            return cls._render_appointment_cancelled(raw_context, ctx_esc)
        if template_code == "APPOINTMENT_REMINDER_24H":
            return cls._render_appointment_reminder_24h(raw_context, ctx_esc)
        if template_code == "AUTH_VERIFICATION":
            return cls._render_auth_verification(raw_context, ctx_esc)
        if template_code == "AUTH_PASSWORD_RESET":
            return cls._render_auth_password_reset(raw_context, ctx_esc)
        if template_code == "DOCUMENT_REQUESTED":
            return cls._render_document_requested(raw_context, ctx_esc)
        if template_code == "NEW_MESSAGE":
            return cls._render_new_message(raw_context, ctx_esc)

        raise AppError(
            code="UNKNOWN_EMAIL_TEMPLATE",
            message=f"Unknown email template code '{template_code}'.",
            status_code=400,
        )

    # -------------------------------------------------------------------------
    # 1. Appointment Confirmation
    # -------------------------------------------------------------------------
    @classmethod
    def _render_appointment_confirmation(
        cls, ctx: dict[str, Any], ctx_esc: dict[str, Any]
    ) -> tuple[str, str, str]:
        ref = ctx.get("reference", "HAMZ-APPT")
        subject = f"Confirmed: Consultation with HAMZ Migration ({ref})"

        applicant = ctx.get("applicant_name", "Applicant")
        c_type = ctx.get("consultation_type_name", "Initial Consultation")
        m_time = ctx.get("melbourne_time", "Scheduled Time")
        k_time = ctx.get("karachi_time", "Scheduled Time")
        m_mode = ctx.get("meeting_mode_label", "Online Video")
        join_url = ctx.get("join_url")
        if join_url:
            join_url = validate_email_url(join_url, "join_url")
        portal_url = validate_email_url(
            ctx.get("portal_url", build_public_url("portal")), "portal_url"
        )

        text = (
            f"Dear {applicant},\n\n"
            f"Your consultation booking has been confirmed.\n\n"
            f"Consultation Type: {c_type}\n"
            f"Reference: {ref}\n"
            f"Melbourne Time: {m_time}\n"
            f"Pakistan Time: {k_time}\n"
            f"Meeting Format: {m_mode}\n"
        )
        if join_url:
            text += f"Google Meet Link: {join_url}\n"
        text += (
            f"\nNotice Policy: Cancellations or rescheduling must be completed at least "
            f"24 hours prior to the scheduled start time.\n\n"
            f"View or manage your consultation in the Applicant Portal:\n{portal_url}\n\n"
            f"{FOOTER_DISCLAIMER}\n"
        )

        join_snippet = ""
        if join_url:
            esc_join = html.escape(join_url)
            join_snippet = (
                f"<p><strong>Video Link:</strong> <a href='{esc_join}'>{esc_join}</a></p>"
            )

        body_html = f"""
          <h2 class="greeting">Dear {ctx_esc.get("applicant_name", "Applicant")},</h2>
          <p>Your consultation booking with HAMZ Migration has been confirmed.</p>
          <div class="detail-card">
            <p><strong>Consultation Type:</strong> {ctx_esc.get("consultation_type_name", "Initial Consultation")}</p>
            <p><strong>Booking Reference:</strong> {ctx_esc.get("reference", "HAMZ-APPT")}</p>
            <p><strong>Melbourne Time:</strong> {ctx_esc.get("melbourne_time", "Scheduled Time")}</p>
            <p><strong>Pakistan Time:</strong> {ctx_esc.get("karachi_time", "Scheduled Time")}</p>
            <p><strong>Meeting Format:</strong> {ctx_esc.get("meeting_mode_label", "Online Video")}</p>
            {join_snippet}
          </div>
          <p>
            <a href="{html.escape(portal_url)}" class="btn">
              View Appointment in Portal
            </a>
          </p>
          <div class="notice">
            <p><strong>24-Hour Notice Policy:</strong> Per our client agreement, cancellations or reschedules must be made at least 24 hours prior to the scheduled consultation time via your Applicant Portal.</p>
          </div>
        """
        return subject, text, _render_html_shell(subject, body_html)

    # -------------------------------------------------------------------------
    # 2. Appointment Rescheduled
    # -------------------------------------------------------------------------
    @classmethod
    def _render_appointment_rescheduled(
        cls, ctx: dict[str, Any], ctx_esc: dict[str, Any]
    ) -> tuple[str, str, str]:
        ref = ctx.get("reference", "HAMZ-APPT")
        subject = f"Updated: Consultation Rescheduled ({ref})"

        applicant = ctx.get("applicant_name", "Applicant")
        m_time = ctx.get("melbourne_time", "New Time")
        k_time = ctx.get("karachi_time", "New Time")
        reason = ctx.get("reason", "Rescheduled per request")
        join_url = ctx.get("join_url")
        if join_url:
            join_url = validate_email_url(join_url, "join_url")
        portal_url = validate_email_url(
            ctx.get("portal_url", build_public_url("portal")), "portal_url"
        )

        text = (
            f"Dear {applicant},\n\n"
            f"Your consultation ({ref}) has been rescheduled.\n\n"
            f"New Melbourne Time: {m_time}\n"
            f"New Pakistan Time: {k_time}\n"
            f"Reason: {reason}\n"
        )
        if join_url:
            text += f"Google Meet Link: {join_url}\n"
        text += (
            f"\nManage your appointment in the Applicant Portal:\n{portal_url}\n\n"
            f"{FOOTER_DISCLAIMER}\n"
        )

        join_snippet = ""
        if join_url:
            esc_join = html.escape(join_url)
            join_snippet = (
                f"<p><strong>Updated Video Link:</strong> <a href='{esc_join}'>{esc_join}</a></p>"
            )

        body_html = f"""
          <h2 class="greeting">Dear {ctx_esc.get("applicant_name", "Applicant")},</h2>
          <p>Your consultation booking with HAMZ Migration has been rescheduled.</p>
          <div class="detail-card">
            <p><strong>Booking Reference:</strong> {ctx_esc.get("reference", "HAMZ-APPT")}</p>
            <p><strong>New Melbourne Time:</strong> {ctx_esc.get("melbourne_time", "New Time")}</p>
            <p><strong>New Pakistan Time:</strong> {ctx_esc.get("karachi_time", "New Time")}</p>
            <p><strong>Reason:</strong> {ctx_esc.get("reason", "Rescheduled per request")}</p>
            {join_snippet}
          </div>
          <p>
            <a href="{html.escape(portal_url)}" class="btn">
              View Updated Appointment
            </a>
          </p>
        """
        return subject, text, _render_html_shell(subject, body_html)

    # -------------------------------------------------------------------------
    # 3. Appointment Cancelled
    # -------------------------------------------------------------------------
    @classmethod
    def _render_appointment_cancelled(
        cls, ctx: dict[str, Any], ctx_esc: dict[str, Any]
    ) -> tuple[str, str, str]:
        ref = ctx.get("reference", "HAMZ-APPT")
        subject = f"Cancelled: Consultation Booking ({ref})"

        applicant = ctx.get("applicant_name", "Applicant")
        reason = ctx.get("reason", "Cancelled per request")
        booking_url = validate_email_url(
            ctx.get("booking_url", build_public_url("book_consultation")), "booking_url"
        )

        text = (
            f"Dear {applicant},\n\n"
            f"Your consultation booking ({ref}) has been cancelled.\n\n"
            f"Reason: {reason}\n\n"
            f"If you wish to book an alternative time slot, please visit:\n{booking_url}\n\n"
            f"{FOOTER_DISCLAIMER}\n"
        )

        body_html = f"""
          <h2 class="greeting">Dear {ctx_esc.get("applicant_name", "Applicant")},</h2>
          <p>Your consultation booking with HAMZ Migration has been cancelled.</p>
          <div class="detail-card">
            <p><strong>Booking Reference:</strong> {ctx_esc.get("reference", "HAMZ-APPT")}</p>
            <p><strong>Reason:</strong> {ctx_esc.get("reason", "Cancelled per request")}</p>
          </div>
          <p>If you wish to schedule an alternative appointment, you may do so at any time.</p>
          <p>
            <a href="{html.escape(booking_url)}" class="btn">
              Book New Consultation
            </a>
          </p>
        """
        return subject, text, _render_html_shell(subject, body_html)

    # -------------------------------------------------------------------------
    # 4. Appointment 24-Hour Reminder
    # -------------------------------------------------------------------------
    @classmethod
    def _render_appointment_reminder_24h(
        cls, ctx: dict[str, Any], ctx_esc: dict[str, Any]
    ) -> tuple[str, str, str]:
        ref = ctx.get("reference", "HAMZ-APPT")
        subject = f"Reminder: Consultation with HAMZ Migration Tomorrow ({ref})"

        applicant = ctx.get("applicant_name", "Applicant")
        m_time = ctx.get("melbourne_time", "Scheduled Time")
        k_time = ctx.get("karachi_time", "Scheduled Time")
        m_mode = ctx.get("meeting_mode_label", "Online Video")
        join_url = ctx.get("join_url")
        if join_url:
            join_url = validate_email_url(join_url, "join_url")
        portal_url = validate_email_url(
            ctx.get("portal_url", build_public_url("portal")), "portal_url"
        )

        text = (
            f"Dear {applicant},\n\n"
            f"This is a reminder that your consultation ({ref}) is scheduled in 24 hours.\n\n"
            f"Melbourne Time: {m_time}\n"
            f"Pakistan Time: {k_time}\n"
            f"Meeting Format: {m_mode}\n"
        )
        if join_url:
            text += f"Google Meet Link: {join_url}\n"
        text += (
            f"\nPlease ensure you have a quiet environment and any relevant questions prepared.\n\n"
            f"View consultation details in your Applicant Portal:\n{portal_url}\n\n"
            f"{FOOTER_DISCLAIMER}\n"
        )

        join_snippet = ""
        if join_url:
            esc_join = html.escape(join_url)
            join_snippet = (
                f"<p><strong>Video Link:</strong> <a href='{esc_join}'>{esc_join}</a></p>"
            )

        body_html = f"""
          <h2 class="greeting">Dear {ctx_esc.get("applicant_name", "Applicant")},</h2>
          <p>This is a reminder that your consultation with HAMZ Migration is scheduled in 24 hours.</p>
          <div class="detail-card">
            <p><strong>Booking Reference:</strong> {ctx_esc.get("reference", "HAMZ-APPT")}</p>
            <p><strong>Melbourne Time:</strong> {ctx_esc.get("melbourne_time", "Scheduled Time")}</p>
            <p><strong>Pakistan Time:</strong> {ctx_esc.get("karachi_time", "Scheduled Time")}</p>
            <p><strong>Meeting Format:</strong> {ctx_esc.get("meeting_mode_label", "Online Video")}</p>
            {join_snippet}
          </div>
          <p>
            <a href="{html.escape(portal_url)}" class="btn">
              View Appointment Details
            </a>
          </p>
        """
        return subject, text, _render_html_shell(subject, body_html)

    # -------------------------------------------------------------------------
    # 5. Auth Email Verification
    # -------------------------------------------------------------------------
    @classmethod
    def _render_auth_verification(
        cls, ctx: dict[str, Any], ctx_esc: dict[str, Any]
    ) -> tuple[str, str, str]:
        subject = "Verify your email address — HAMZ Migration"
        applicant = ctx.get("applicant_name", "Applicant")
        verification_url = validate_email_url(
            ctx.get("verification_url", build_public_url("verify_email")),
            "verification_url",
        )

        text = (
            f"Dear {applicant},\n\n"
            f"Thank you for registering with HAMZ Migration.\n\n"
            f"Please verify your email address by visiting the following link:\n"
            f"{verification_url}\n\n"
            f"Security Notice: This link is single-use and expires in 30 minutes. "
            f"If you did not create an account, please ignore this email.\n\n"
            f"{FOOTER_DISCLAIMER}\n"
        )

        body_html = f"""
          <h2 class="greeting">Dear {ctx_esc.get("applicant_name", "Applicant")},</h2>
          <p>Thank you for creating an account with HAMZ Migration.</p>
          <p>Please click the button below to verify your email address and activate your account:</p>
          <p>
            <a href="{html.escape(verification_url)}" class="btn">
              Verify Email Address
            </a>
          </p>
          <div class="notice">
            <p><strong>Security Notice:</strong> This single-use link expires in 30 minutes. If you did not create an account with HAMZ Migration, please disregard this email.</p>
          </div>
        """
        return subject, text, _render_html_shell(subject, body_html)

    # -------------------------------------------------------------------------
    # 6. Auth Password Reset
    # -------------------------------------------------------------------------
    @classmethod
    def _render_auth_password_reset(
        cls, ctx: dict[str, Any], ctx_esc: dict[str, Any]
    ) -> tuple[str, str, str]:
        subject = "Reset your password — HAMZ Migration"
        applicant = ctx.get("applicant_name", "User")
        reset_url = validate_email_url(
            ctx.get("reset_url", build_public_url("reset_password")),
            "reset_url",
        )

        text = (
            f"Dear {applicant},\n\n"
            f"We received a request to reset your password for your HAMZ Migration account.\n\n"
            f"Click the link below to set a new password:\n"
            f"{reset_url}\n\n"
            f"Security Notice: This link is single-use and expires in 30 minutes. "
            f"If you did not request this change, your account remains secure and you can ignore this email.\n\n"
            f"{FOOTER_DISCLAIMER}\n"
        )

        body_html = f"""
          <h2 class="greeting">Dear {ctx_esc.get("applicant_name", "User")},</h2>
          <p>We received a request to reset the password for your HAMZ Migration account.</p>
          <p>Please click the button below to set a new password:</p>
          <p>
            <a href="{html.escape(reset_url)}" class="btn">
              Reset Password
            </a>
          </p>
          <div class="notice">
            <p><strong>Security Notice:</strong> This link is single-use and expires in 30 minutes. If you did not request a password reset, no action is required and your account remains secure.</p>
          </div>
        """
        return subject, text, _render_html_shell(subject, body_html)

    # -------------------------------------------------------------------------
    # 7. Document Requested
    # -------------------------------------------------------------------------
    @classmethod
    def _render_document_requested(
        cls, ctx: dict[str, Any], ctx_esc: dict[str, Any]
    ) -> tuple[str, str, str]:
        title = ctx.get("document_title", "Supporting Document")
        subject = f"Document Requested: {title} — HAMZ Migration"

        applicant = ctx.get("applicant_name", "Applicant")
        category = ctx.get("category", "IDENTITY")
        instructions = ctx.get("instructions", "Please upload the requested document.")
        portal_url = validate_email_url(
            ctx.get("portal_url", build_public_url("portal")), "portal_url"
        )

        text = (
            f"Dear {applicant},\n\n"
            f"Your migration consultant has requested a supporting document for your matter.\n\n"
            f"Document Title: {title}\n"
            f"Category: {category}\n"
            f"Instructions: {instructions}\n\n"
            f"Please sign in to your secure Applicant Portal to upload this document:\n"
            f"{portal_url}\n\n"
            f"Privacy Note: Per security policy (ADR-016), document uploads are strictly authenticated. "
            f"Never send personal identification documents by unencrypted email.\n\n"
            f"{FOOTER_DISCLAIMER}\n"
        )

        body_html = f"""
          <h2 class="greeting">Dear {ctx_esc.get("applicant_name", "Applicant")},</h2>
          <p>Your registered migration consultant has requested a supporting document for your matter.</p>
          <div class="detail-card">
            <p><strong>Document Requested:</strong> {ctx_esc.get("document_title", "Supporting Document")}</p>
            <p><strong>Category:</strong> {ctx_esc.get("category", "IDENTITY")}</p>
            <p><strong>Instructions:</strong> {ctx_esc.get("instructions", "Please upload the requested document.")}</p>
          </div>
          <p>
            <a href="{html.escape(portal_url)}" class="btn">
              Upload Document in Portal
            </a>
          </p>
          <div class="notice">
            <p><strong>Privacy Policy (ADR-016):</strong> Document uploads are conducted exclusively through your secure Applicant Portal with malware scanning and access control. Please never email passports or sensitive documents directly.</p>
          </div>
        """
        return subject, text, _render_html_shell(subject, body_html)

    # -------------------------------------------------------------------------
    # 8. New portal message (WP16)
    # -------------------------------------------------------------------------
    @classmethod
    def _render_new_message(
        cls, ctx: dict[str, Any], ctx_esc: dict[str, Any]
    ) -> tuple[str, str, str]:
        """Data-minimised: says a message is waiting, never includes its content."""
        subject = "You have a new message — HAMZ Migration"
        applicant = ctx.get("applicant_name", "Applicant")
        portal_url = validate_email_url(
            ctx.get("portal_url", build_public_url("portal")), "portal_url"
        )
        text = (
            f"Dear {applicant},\n\n"
            "You have a new message about your matter in your secure Applicant Portal.\n"
            "For your privacy the message itself is not included in this email.\n\n"
            f"Sign in to read and reply:\n{portal_url}\n\n"
            f"{FOOTER_DISCLAIMER}\n"
        )
        body_html = f"""
          <h2 class="greeting">Dear {ctx_esc.get("applicant_name", "Applicant")},</h2>
          <p>You have a new message about your matter in your secure Applicant Portal.</p>
          <p>For your privacy the message itself is not included in this email.</p>
          <p>
            <a href="{html.escape(portal_url)}" class="btn">Read message in Portal</a>
          </p>
        """
        return subject, text, _render_html_shell(subject, body_html)
