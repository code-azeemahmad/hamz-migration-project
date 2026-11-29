import contextlib
import json
import logging
import os
import secrets
from datetime import UTC, datetime
from pathlib import Path

from app.communications.base import EmailDeliveryResult, EmailMessage, EmailProvider
from app.core.config import get_settings

logger = logging.getLogger("hamz.communications.local_email")


class LocalFilesystemEmailProvider(EmailProvider):
    """Local filesystem email provider.

    Saves email payloads as structured JSON metadata and HTML/text previews
    in a private directory outside web roots with 0700/0600 permissions.
    Makes zero external network calls ($0 cloud budget).
    """

    def __init__(self, storage_path: str | Path | None = None) -> None:
        raw_path = storage_path or get_settings().email_vault_path
        self._storage_dir = Path(raw_path).resolve()
        self._ensure_storage_dir()

    def _ensure_storage_dir(self) -> None:
        """Create storage directory with restrictive permissions."""
        self._storage_dir.mkdir(parents=True, exist_ok=True)
        with contextlib.suppress(OSError):
            os.chmod(self._storage_dir, 0o700)

    @property
    def storage_dir(self) -> Path:
        return self._storage_dir

    def send_email(self, message: EmailMessage) -> EmailDeliveryResult:
        """Save email message as structured JSON metadata and HTML/text file."""
        now = datetime.now(UTC)
        token = secrets.token_hex(8)
        timestamp_str = now.strftime("%Y%m%d_%H%M%S")
        file_prefix = f"email_{timestamp_str}_{token}"

        json_path = (self._storage_dir / f"{file_prefix}.json").resolve()
        txt_path = (self._storage_dir / f"{file_prefix}.txt").resolve()
        html_path = (self._storage_dir / f"{file_prefix}.html").resolve()

        # Path traversal prevention
        for p in (json_path, txt_path, html_path):
            if not str(p).startswith(str(self._storage_dir)):
                return EmailDeliveryResult(
                    success=False,
                    error_message="Path traversal attempt detected in email outbox storage.",
                )

        provider_message_id = f"local-mail-{token}"
        metadata_dict = {
            "provider_message_id": provider_message_id,
            "recipient": message.recipient,
            "sender": message.sender,
            "subject": message.subject,
            "created_at": now.isoformat(),
            "metadata": message.metadata,
        }

        try:
            self._ensure_storage_dir()

            # Write JSON metadata
            with open(json_path, "w", encoding="utf-8") as f:
                json.dump(metadata_dict, f, indent=2)
            with contextlib.suppress(OSError):
                os.chmod(json_path, 0o600)

            # Write plain text body
            with open(txt_path, "w", encoding="utf-8") as f:
                f.write(message.body_text)
            with contextlib.suppress(OSError):
                os.chmod(txt_path, 0o600)

            # Write HTML body if present
            if message.body_html:
                with open(html_path, "w", encoding="utf-8") as f:
                    f.write(message.body_html)
                with contextlib.suppress(OSError):
                    os.chmod(html_path, 0o600)

            logger.info(
                "Local email saved: recipient=%s subject='%s' id=%s",
                message.recipient,
                message.subject,
                metadata_dict["provider_message_id"],
            )

            return EmailDeliveryResult(
                success=True,
                provider_message_id=provider_message_id,
                delivered_at=now,
            )

        except Exception as exc:
            logger.error("Failed to write local email artifact: %s", exc, exc_info=True)
            return EmailDeliveryResult(
                success=False,
                error_message=f"LocalFilesystemEmailProvider write error: {exc}",
            )

    def health_check(self) -> bool:
        """Verify storage directory is writable."""
        try:
            self._ensure_storage_dir()
            probe_path = self._storage_dir / f".health_probe_{secrets.token_hex(4)}"
            with open(probe_path, "w", encoding="utf-8") as f:
                f.write("probe")
            probe_path.unlink()
            return True
        except Exception:
            return False
