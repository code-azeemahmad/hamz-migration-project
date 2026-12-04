"""Selects the configured storage provider (local disk or Amazon S3)."""

from functools import lru_cache
from typing import Any

from app.core.config import get_settings
from app.storage.base import StorageProvider
from app.storage.local import LocalFilesystemStorageProvider


@lru_cache(maxsize=1)
def get_s3_client() -> Any:
    import boto3
    from botocore.config import Config

    settings = get_settings()
    return boto3.client(
        "s3",
        region_name=settings.aws_region,
        endpoint_url=settings.s3_endpoint_url or None,
        config=Config(
            retries={"max_attempts": 3, "mode": "standard"},
            # S3-compatible local endpoints (moto server rehearsal) need path-style addressing.
            s3={"addressing_style": "path" if settings.s3_endpoint_url else "auto"},
        ),
    )


def get_storage() -> StorageProvider:
    settings = get_settings()
    if settings.storage_backend == "s3":
        from app.storage.s3 import S3StorageProvider

        return S3StorageProvider(
            bucket=settings.s3_document_bucket or "",
            client=get_s3_client(),
            kms_key_id=settings.s3_kms_key_id,
        )
    return LocalFilesystemStorageProvider(settings.storage_vault_path)
