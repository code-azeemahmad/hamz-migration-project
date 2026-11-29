"""Amazon SES Email Provider Stub.

In accordance with ODR-005 and project governance constraints:
- AWS provisioning is NOT AUTHORIZED ($0 cloud spend).
- Live SES email dispatch is NOT AUTHORIZED in the local engineering baseline.
This class documents the cloud portability interface for future Phase 8 release.
"""

from app.communications.base import EmailDeliveryResult, EmailMessage, EmailProvider
from app.core.exceptions import AppError


class AmazonSESEmailProvider(EmailProvider):
    """Production Amazon SES email provider stub (AWS ap-southeast-2)."""

    def __init__(self, region_name: str = "ap-southeast-2") -> None:
        self._region = region_name

    def send_email(self, message: EmailMessage) -> EmailDeliveryResult:
        raise AppError(
            code="AWS_SES_NOT_AUTHORIZED",
            message="Amazon SES is not authorized in local engineering mode (ODR-005).",
            status_code=501,
        )

    def health_check(self) -> bool:
        return False
