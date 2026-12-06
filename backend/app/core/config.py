import base64
import ipaddress
import re
import socket
from functools import lru_cache
from typing import Literal
from urllib.parse import urlsplit

from cryptography.fernet import Fernet
from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_LOCAL_DEV_DEFAULT_FERNET_KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY="
# A full KMS key ARN: the document bucket policy compares key ARNs, so an alias or a bare
# key ID would make every upload fail (WP14C SEC-04 condition).
_KMS_KEY_ARN = re.compile(
    r"arn:aws:kms:[a-z0-9-]+:\d{12}:key/[0-9a-f-]{36}|arn:aws:kms:[a-z0-9-]+:\d{12}:key/mrk-[0-9a-f]{32}"
)


def _is_loopback_host(host: str) -> bool:
    """Loopback/unspecified check that also catches 127.x, short IPv4 forms (127.1),
    0.0.0.0, IPv4-mapped IPv6 and a trailing dot (WP14E L4)."""
    name = host.strip().lower().rstrip(".")
    if not name or name == "localhost" or name.endswith(".localhost"):
        return True
    try:
        addr = ipaddress.ip_address(name.strip("[]"))
    except ValueError:
        if not re.fullmatch(r"[0-9xa-f.]+", name):
            return False
        try:  # inet_aton accepts the short/legacy IPv4 forms browsers resolve
            addr = ipaddress.IPv4Address(socket.inet_aton(name))
        except OSError:
            return False
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
        addr = addr.ipv4_mapped
    return addr.is_loopback or addr.is_unspecified


def _key_bytes(key: str) -> bytes:
    """Decoded key material (what Fernet actually uses), for equality checks (WP14E L2)."""
    try:
        return base64.urlsafe_b64decode(key.encode("utf-8"))
    except Exception:
        return key.encode("utf-8")


class Settings(BaseSettings):
    """Application settings validated from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
        # WP14E L1: validation errors must not echo setting values (keys, DB passwords)
        # into startup logs.
        hide_input_in_errors=True,
    )

    app_name: str = "HAMZ Migration API"
    app_version: str = "0.1.0"
    environment: Literal["local", "test", "staging", "production"] = "local"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"

    database_url: str = Field(
        default="postgresql+psycopg://hamz_app:hamz_app_local_only@localhost:5432/hamz_local",
        description="Runtime SQLAlchemy database URL (least-privilege app_user role).",
    )
    migration_database_url: str | None = Field(
        default=None,
        description="Migration-owner SQLAlchemy URL used strictly by Alembic.",
    )
    allowed_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"]
    )
    public_base_url: str = Field(
        default="http://localhost:3000",
        description=(
            "Public origin of the Next.js site used to build links in emails "
            "(scheme + host only). Must be https:// outside local/test (WP14B SEC-02)."
        ),
    )
    api_docs_enabled: bool | None = Field(
        default=None,
        description=(
            "Expose /api/docs and /api/openapi.json. Defaults to enabled only in "
            "local/test; prohibited in staging/production (WP14B SEC-20)."
        ),
    )
    admin_sweep_endpoints_enabled: bool | None = Field(
        default=None,
        description=(
            "Expose on-demand worker/calendar sweep endpoints that run background work inside "
            "an API request. Local/test only; prohibited in staging/production (SEC-11)."
        ),
    )

    # WP9.2 Security & Session Core settings
    local_encryption_key: SecretStr = Field(
        default=SecretStr(_LOCAL_DEV_DEFAULT_FERNET_KEY),
        description=(
            "Legacy single Fernet key. Used only when ENCRYPTION_KEYS is unset. Prefer "
            "ENCRYPTION_KEYS in deployed environments (WP14D, SEC-05)."
        ),
    )
    # WP14D (SEC-05): versioned key ring. Comma-separated Fernet keys, NEWEST FIRST. New data
    # is encrypted with the first key; any listed key can decrypt. Rotation: prepend a new
    # key, deploy, run scripts/rotate_encryption_keys.py, then drop the old key and deploy.
    encryption_keys: SecretStr | None = Field(
        default=None,
        description="Comma-separated Fernet keys, newest first (encrypt: first; decrypt: any).",
    )
    session_ttl_hours: int = Field(default=24, ge=1, le=720)
    auth_token_ttl_minutes: int = Field(default=30, ge=5, le=1440)
    lockout_max_attempts: int = Field(default=5, ge=3, le=20)
    lockout_cooldown_minutes: int = Field(default=15, ge=1, le=120)
    ip_rate_limit_max_attempts: int = Field(default=20, ge=5, le=200)
    ip_rate_limit_window_minutes: int = Field(default=15, ge=1, le=120)
    rate_limit_enabled: bool = Field(
        default=True,
        description=(
            "Postgres-backed request rate limits (HM-031 / SEC-08). May be disabled only in "
            "local/test (e.g. for load tests); always on in staging/production."
        ),
    )
    bot_min_form_fill_seconds: int = Field(
        default=3,
        ge=0,
        le=60,
        description="Public-form submissions faster than this get a decoy success (HM-031).",
    )
    require_applicant_mfa: bool = False
    cookie_secure: bool = False
    cookie_samesite: Literal["lax", "strict"] = "lax"

    google_calendar_mode: Literal["mock"] = "mock"
    calendar_sync_stale_minutes: int = Field(default=15, ge=1, le=120)
    min_booking_notice_hours: int = Field(
        default=2,
        ge=0,
        le=168,
        description=(
            "Minimum notice hours required prior to booking an appointment "
            "(unratified technical default)."
        ),
    )
    public_uploads_enabled: Literal[False] = False
    automated_deletion_enabled: Literal[False] = False

    # WP11 Document Management settings
    storage_vault_path: str = Field(
        default="storage/vault",
        description="Private local filesystem storage root outside public web directories.",
    )
    scanner_mode: Literal[
        "local_signature", "clamav", "clamav_with_fallback", "test", "guardduty_s3"
    ] = "local_signature"
    clamav_host: str = "localhost"
    clamav_port: int = 3310
    clamav_timeout_seconds: float = 5.0
    max_upload_size_bytes: int = Field(default=25 * 1024 * 1024, ge=1, le=100 * 1024 * 1024)

    # ODR-008 lean AWS adapters (WP-AWS-01L). Local defaults keep everything on disk.
    storage_backend: Literal["local", "s3"] = "local"
    aws_region: str = "ap-southeast-2"
    s3_document_bucket: str | None = None
    s3_kms_key_id: str | None = Field(
        default=None, description="KMS key ARN/alias for SSE-KMS on the document bucket."
    )
    s3_endpoint_url: str | None = Field(
        default=None, description="Local S3-compatible endpoint (MinIO) for rehearsal only."
    )
    async_scan_timeout_minutes: int = Field(
        default=30,
        ge=5,
        le=1440,
        description="Pending GuardDuty verdicts older than this fail closed as SCAN_ERROR.",
    )
    ses_configuration_set: str | None = None

    # WP13 Communications & Background Jobs settings
    email_provider_mode: Literal["local", "ses", "mock"] = "local"
    email_sender: str = Field(
        default="HAMZ Migration <no-reply@hamzmigration.com>",
        pattern=r"^([^<>\r\n]+ <)?[^@<>\s]+@[^@<>\s]+\.[^@<>\s]+>?$",
        description="From address for outgoing email. Its domain must be verified in SES.",
    )
    email_vault_path: str = Field(
        default="storage/emails",
        description="Private local filesystem email outbox root outside public web directories.",
    )
    background_worker_poll_interval_seconds: float = Field(default=2.0, ge=0.1, le=60.0)
    background_worker_max_attempts: int = Field(default=3, ge=1, le=10)
    background_worker_batch_size: int = Field(default=10, ge=1, le=100)

    @field_validator("database_url")
    @classmethod
    def validate_database_url(cls, value: str) -> str:
        if not value.startswith("postgresql"):
            raise ValueError("database_url must target PostgreSQL")
        return value

    @field_validator("public_base_url")
    @classmethod
    def validate_public_base_url(cls, value: str) -> str:
        stripped = value.strip().rstrip("/")
        parts = urlsplit(stripped)
        if parts.scheme not in {"http", "https"} or not parts.netloc:
            raise ValueError("public_base_url must be an absolute http(s) origin.")
        if parts.path or parts.query or parts.fragment:
            raise ValueError("public_base_url must not contain a path, query or fragment.")
        return stripped

    def fernet_keys(self) -> list[str]:
        """The encryption key ring, newest first. Values are secret: never log them."""
        if self.encryption_keys is not None:
            return [
                k.strip() for k in self.encryption_keys.get_secret_value().split(",") if k.strip()
            ]
        return [self.local_encryption_key.get_secret_value()]

    @property
    def is_deployed_environment(self) -> bool:
        """True for staging/production, where local-only conveniences are prohibited."""
        return self.environment in {"staging", "production"}

    @property
    def effective_api_docs_enabled(self) -> bool:
        if self.api_docs_enabled is None:
            return not self.is_deployed_environment
        return self.api_docs_enabled

    @property
    def effective_admin_sweep_endpoints_enabled(self) -> bool:
        if self.admin_sweep_endpoints_enabled is None:
            return not self.is_deployed_environment
        return self.admin_sweep_endpoints_enabled

    @model_validator(mode="after")
    def validate_non_local_security_defaults(self) -> "Settings":
        if "*" in self.allowed_origins:
            raise ValueError("Wildcard CORS origin '*' is prohibited when credentials are enabled.")
        # SEC-05: validate the key ring at startup in every environment, so a malformed key
        # fails the process immediately instead of as a 500 on first use. Messages name the
        # key position only, never its value.
        keys = self.fernet_keys()
        if not keys:
            raise ValueError("encryption_keys must contain at least one key.")
        if len({_key_bytes(k) for k in keys}) != len(keys):
            raise ValueError("encryption_keys must not contain duplicate keys.")
        for position, key in enumerate(keys, start=1):
            try:
                Fernet(key.encode("utf-8"))
            except Exception:
                raise ValueError(f"encryption key #{position} is not a valid Fernet key.") from None
        if self.environment in {"staging", "production"}:
            if not self.public_base_url.startswith("https://"):
                raise ValueError("public_base_url must use https:// outside local/test.")
            if _is_loopback_host(urlsplit(self.public_base_url).hostname or ""):
                raise ValueError("public_base_url must not be a loopback host outside local/test.")
            # SEC-10: the credentialed CORS/Origin allow-list must be production origins only.
            for origin in self.allowed_origins:
                host = urlsplit(origin).hostname or ""
                if not origin.startswith("https://") or _is_loopback_host(host):
                    raise ValueError(
                        "allowed_origins must be https:// non-loopback origins outside local/test."
                    )
            if self.api_docs_enabled:
                raise ValueError("API docs must not be enabled outside local/test.")
            if not self.rate_limit_enabled:
                raise ValueError("rate_limit_enabled must be True outside local/test.")
            if self.admin_sweep_endpoints_enabled:
                raise ValueError("Admin sweep endpoints must not be enabled outside local/test.")
            if self.email_provider_mode != "ses":
                raise ValueError(
                    "email_provider_mode must be 'ses' outside local/test; local/mock "
                    "providers persist or discard message bodies."
                )
            if "hamz_app_local_only" in self.database_url:
                raise ValueError(
                    "Default local database password is prohibited outside local/test."
                )
            dev_default = _key_bytes(_LOCAL_DEV_DEFAULT_FERNET_KEY)
            if any(_key_bytes(k) == dev_default for k in keys):
                raise ValueError("Default local encryption key is prohibited outside local/test.")
            if not self.cookie_secure:
                raise ValueError("cookie_secure must be True outside local/test.")
            # ODR-008: deployed environments keep documents in S3 and scan them with
            # GuardDuty. No local disk vault, no heuristic-only scanning, no scanner fallback.
            if self.storage_backend != "s3" or not self.s3_document_bucket:
                raise ValueError(
                    "storage_backend must be 's3' with s3_document_bucket set outside local/test."
                )
            if not self.s3_kms_key_id:
                raise ValueError("s3_kms_key_id (SSE-KMS) is required outside local/test.")
            if not _KMS_KEY_ARN.fullmatch(self.s3_kms_key_id):
                raise ValueError(
                    "s3_kms_key_id must be a KMS key ARN (not an alias or ID) outside local/test."
                )
            if self.s3_endpoint_url:
                raise ValueError("s3_endpoint_url (S3-compatible endpoint) is local-only.")
            if self.scanner_mode != "guardduty_s3":
                raise ValueError("scanner_mode must be 'guardduty_s3' outside local/test.")
            if self.aws_region != "ap-southeast-2":
                raise ValueError("aws_region must be ap-southeast-2 (ODR-001 data residency).")
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached validated settings."""
    return Settings()
