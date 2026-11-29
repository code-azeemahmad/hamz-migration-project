from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Protocol


@dataclass(frozen=True)
class EmailMessage:
    """Represents an outgoing email message."""

    recipient: str
    subject: str
    body_text: str
    body_html: str | None = None
    sender: str = "HAMZ Migration <no-reply@hamzmigration.com>"
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class EmailDeliveryResult:
    """Represents the outcome of an email dispatch operation."""

    success: bool
    provider_message_id: str | None = None
    error_message: str | None = None
    delivered_at: datetime | None = None


class EmailProvider(Protocol):
    """Abstract protocol for email delivery providers."""

    def send_email(self, message: EmailMessage) -> EmailDeliveryResult:
        """Deliver an email message or record failure."""
        ...

    def health_check(self) -> bool:
        """Verify that the provider is healthy and configured."""
        ...
