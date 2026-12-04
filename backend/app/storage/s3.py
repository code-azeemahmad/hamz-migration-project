"""Amazon S3 document storage (ODR-008 lean AWS baseline, WP-AWS-01L).

Private bucket in ap-southeast-2 with Block Public Access, SSE-KMS (bucket key) and
versioning, all enforced by infrastructure (``infra/terraform``). This adapter adds
defence in depth: every write requests SSE-KMS with the configured key, keys are
restricted to the application's known partitions, and objects are never made public
or given presigned URLs here (downloads stream through the authenticated API).
"""

from __future__ import annotations

import io
import re
from typing import Any, BinaryIO

from botocore.exceptions import ClientError

from app.core.exceptions import AppError
from app.storage.base import StorageProvider

# Partitions used by DocumentService: quarantine/ (awaiting scan), clean/ (available),
# rejected/ (failed validation or malware). Object names are random hex identifiers.
_KEY_RE = re.compile(r"^(quarantine|clean|rejected)/[0-9a-f]{16,64}$")
_NOT_FOUND = {"404", "NoSuchKey", "NotFound"}


class S3StorageProvider(StorageProvider):
    def __init__(
        self,
        *,
        bucket: str,
        client: Any,
        kms_key_id: str | None = None,
    ) -> None:
        if not bucket:
            raise AppError("STORAGE_MISCONFIGURED", "S3 bucket name is required.", 500)
        self._bucket = bucket
        self._client = client
        self._kms_key_id = kms_key_id

    @staticmethod
    def _check_key(key: str) -> str:
        if not _KEY_RE.fullmatch(key):
            raise AppError("INVALID_STORAGE_KEY", "Storage key is not permitted.", 400)
        return key

    def _encryption_args(self) -> dict[str, str]:
        if not self._kms_key_id:
            return {}
        return {"ServerSideEncryption": "aws:kms", "SSEKMSKeyId": self._kms_key_id}

    def save(
        self,
        key: str,
        data: BinaryIO | bytes,
        content_type: str = "application/octet-stream",
    ) -> int:
        body = data if isinstance(data, bytes) else data.read()
        self._client.put_object(
            Bucket=self._bucket,
            Key=self._check_key(key),
            Body=body,
            ContentType=content_type,
            **self._encryption_args(),
        )
        return len(body)

    def get(self, key: str) -> BinaryIO:
        try:
            res = self._client.get_object(Bucket=self._bucket, Key=self._check_key(key))
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") in _NOT_FOUND:
                raise FileNotFoundError(f"Storage object '{key}' not found.") from exc
            raise
        # Documents are capped at max_upload_size_bytes (25 MB), so buffering is bounded.
        return io.BytesIO(res["Body"].read())

    def delete(self, key: str) -> bool:
        if not self.exists(key):
            return False
        self._client.delete_object(Bucket=self._bucket, Key=self._check_key(key))
        return True

    def move(self, src_key: str, dst_key: str) -> bool:
        """S3 has no rename: copy (re-encrypting with the same key), then delete the source."""
        src = self._check_key(src_key)
        dst = self._check_key(dst_key)
        if not self.exists(src):
            return False
        self._client.copy_object(
            Bucket=self._bucket,
            Key=dst,
            CopySource={"Bucket": self._bucket, "Key": src},
            MetadataDirective="COPY",
            TaggingDirective="COPY",
            **self._encryption_args(),
        )
        self._client.delete_object(Bucket=self._bucket, Key=src)
        return True

    def exists(self, key: str) -> bool:
        try:
            self._client.head_object(Bucket=self._bucket, Key=self._check_key(key))
            return True
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") in _NOT_FOUND:
                return False
            raise

    def get_file_size(self, key: str) -> int:
        try:
            res = self._client.head_object(Bucket=self._bucket, Key=self._check_key(key))
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") in _NOT_FOUND:
                raise FileNotFoundError(f"Storage object '{key}' not found.") from exc
            raise
        return int(res["ContentLength"])

    def get_tags(self, key: str) -> dict[str, str]:
        """Object tags, e.g. the GuardDuty `GuardDutyMalwareScanStatus` verdict."""
        try:
            res = self._client.get_object_tagging(Bucket=self._bucket, Key=self._check_key(key))
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") in _NOT_FOUND:
                raise FileNotFoundError(f"Storage object '{key}' not found.") from exc
            raise
        return {t["Key"]: t["Value"] for t in res.get("TagSet", [])}
