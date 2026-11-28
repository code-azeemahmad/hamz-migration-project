from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings validated from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "HAMZ Migration API"
    app_version: str = "0.1.0"
    environment: Literal["local", "test"] = "local"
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

    google_calendar_mode: Literal["mock"] = "mock"
    calendar_sync_stale_minutes: int = Field(default=15, ge=1, le=120)
    public_uploads_enabled: Literal[False] = False
    automated_deletion_enabled: Literal[False] = False

    @field_validator("database_url")
    @classmethod
    def validate_database_url(cls, value: str) -> str:
        if not value.startswith("postgresql"):
            raise ValueError("database_url must target PostgreSQL")
        return value


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached validated settings."""
    return Settings()
