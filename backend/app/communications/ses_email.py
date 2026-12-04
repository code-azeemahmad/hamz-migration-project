"""Amazon SES (v2 API) email provider, ap-southeast-2 (ODR-001, ODR-008).

Live sending happens only in a deployed environment (staging/production), where the
EC2 instance role grants ``ses:SendEmail`` on the verified identity. In local/test the
provider fails closed (``AWS_SES_NOT_AUTHORIZED``) unless a client is injected, which
unit tests do with ``botocore.stub.Stubber``; no live send is ever made from tests.

Delivery failures are returned as ``EmailDeliveryResult(success=False)`` so the worker
can retry with backoff. Error text holds only the AWS error code, never the recipient
or message content.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from botocore.exceptions import BotoCoreError, ClientError

from app.communications.base import EmailDeliveryResult, EmailMessage, EmailProvider
from app.core.config import get_settings
from app.core.exceptions import AppError

# Errors where a retry cannot help; reported so the job dead-letters quickly.
PERMANENT_ERRORS = frozenset(
    {"MessageRejected", "MailFromDomainNotVerifiedException", "AccountSuspendedException"}
)


class AmazonSESEmailProvider(EmailProvider):
    """Sends through the SES v2 ``SendEmail`` API."""

    def __init__(
        self,
        region_name: str | None = None,
        *,
        client: Any | None = None,
        configuration_set: str | None = None,
    ) -> None:
        settings = get_settings()
        self._region = region_name or settings.aws_region
        self._configuration_set = configuration_set or settings.ses_configuration_set
        if client is None and not settings.is_deployed_environment:
            self._client = None
        elif client is None:
            import boto3
            from botocore.config import Config

            self._client = boto3.client(
                "sesv2",
                region_name=self._region,
                config=Config(retries={"max_attempts": 3, "mode": "standard"}),
            )
        else:
            self._client = client

    def _require_client(self) -> Any:
        if self._client is None:
            raise AppError(
                code="AWS_SES_NOT_AUTHORIZED",
                message="Amazon SES sends only from a deployed environment (ODR-008).",
                status_code=501,
            )
        return self._client

    def send_email(self, message: EmailMessage) -> EmailDeliveryResult:
        client = self._require_client()
        body: dict[str, Any] = {"Text": {"Data": message.body_text, "Charset": "UTF-8"}}
        if message.body_html:
            body["Html"] = {"Data": message.body_html, "Charset": "UTF-8"}
        request: dict[str, Any] = {
            "FromEmailAddress": message.sender,
            "Destination": {"ToAddresses": [message.recipient]},
            "Content": {
                "Simple": {
                    "Subject": {"Data": message.subject, "Charset": "UTF-8"},
                    "Body": body,
                }
            },
        }
        if self._configuration_set:
            request["ConfigurationSetName"] = self._configuration_set
        template = message.metadata.get("template_code")
        if isinstance(template, str) and template.replace("_", "").isalnum():
            request["EmailTags"] = [{"Name": "template", "Value": template}]
        try:
            response = client.send_email(**request)
        except ClientError as exc:
            code = str(exc.response.get("Error", {}).get("Code", "ClientError"))
            prefix = "SES_PERMANENT" if code in PERMANENT_ERRORS else "SES_ERROR"
            return EmailDeliveryResult(success=False, error_message=f"{prefix}:{code}")
        except BotoCoreError as exc:
            return EmailDeliveryResult(
                success=False, error_message=f"SES_ERROR:{type(exc).__name__}"
            )
        return EmailDeliveryResult(
            success=True,
            provider_message_id=response.get("MessageId"),
            delivered_at=datetime.now(UTC),
        )

    def health_check(self) -> bool:
        if self._client is None:
            return False
        try:
            account = self._client.get_account()
        except (ClientError, BotoCoreError):
            return False
        return bool(account.get("SendingEnabled"))
