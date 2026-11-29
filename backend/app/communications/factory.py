from app.communications.base import EmailProvider
from app.communications.local_email import LocalFilesystemEmailProvider
from app.communications.ses_email import AmazonSESEmailProvider
from app.core.config import get_settings
from app.core.exceptions import AppError


def get_email_provider() -> EmailProvider:
    """Return configured email provider instance based on runtime settings."""
    settings = get_settings()
    mode = getattr(settings, "email_provider_mode", "local").upper()

    if mode in {"LOCAL", "LOCAL_FILESYSTEM", "MOCK"}:
        vault_path = getattr(settings, "email_vault_path", "storage/emails")
        return LocalFilesystemEmailProvider(storage_path=vault_path)
    if mode in {"SES", "AMAZON_SES"}:
        return AmazonSESEmailProvider()

    raise AppError(
        code="INVALID_EMAIL_PROVIDER",
        message=f"Unsupported email provider mode: {mode}",
        status_code=500,
    )
