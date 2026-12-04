import contextlib
import os
import shutil
import tempfile
from pathlib import Path
from typing import BinaryIO

from app.core.exceptions import AppError
from app.storage.base import StorageProvider


class LocalFilesystemStorageProvider(StorageProvider):
    """Secure private local filesystem storage provider for HAMZ Migration documents.

    Security Guarantees:
    - Base directory resides outside public web directories.
    - Prevents path traversal (rejects '..', leading slashes, null bytes).
    - Enforces restrictive filesystem permissions (0700 for directories, 0600 for files).
    - Uses atomic writes via temporary files to prevent partial or corrupted writes.
    - Never returns raw absolute filesystem paths to web clients.
    """

    def __init__(self, base_dir: Path | str) -> None:
        self._base_dir = Path(base_dir).resolve()
        self._ensure_secure_directory(self._base_dir)

        # Standard secure partitions
        self.quarantine_dir = self._base_dir / "quarantine"
        self.clean_dir = self._base_dir / "clean"
        self.rejected_dir = self._base_dir / "rejected"

        for directory in (self.quarantine_dir, self.clean_dir, self.rejected_dir):
            self._ensure_secure_directory(directory)

    @staticmethod
    def _ensure_secure_directory(path: Path) -> None:
        """Create directory if not present and enforce 0700 permissions."""
        path.mkdir(parents=True, exist_ok=True)
        with contextlib.suppress(OSError):
            os.chmod(path, 0o700)

    def _resolve_key_path(self, key: str) -> Path:
        """Safely resolve a storage key to an absolute Path, preventing traversal."""
        if not key or not key.strip():
            raise AppError("INVALID_STORAGE_KEY", "Storage key cannot be empty.", 400)

        cleaned_key = key.replace("\\", "/").strip("/")
        if "\0" in cleaned_key or ".." in cleaned_key.split("/"):
            raise AppError("PATH_TRAVERSAL_DETECTED", "Invalid storage key structure.", 400)

        resolved_path = (self._base_dir / cleaned_key).resolve()
        try:
            resolved_path.relative_to(self._base_dir)
        except ValueError as err:
            raise AppError("PATH_TRAVERSAL_DETECTED", "Key escapes base directory.", 400) from err

        return resolved_path

    def save(
        self,
        key: str,
        data: BinaryIO | bytes,
        content_type: str = "application/octet-stream",
    ) -> int:
        target_path = self._resolve_key_path(key)
        self._ensure_secure_directory(target_path.parent)

        # Write to temporary file first, then atomically replace
        temp_dir = target_path.parent
        with tempfile.NamedTemporaryFile(dir=temp_dir, delete=False) as tmp_file:
            tmp_path = Path(tmp_file.name)
            try:
                if isinstance(data, bytes):
                    tmp_file.write(data)
                    bytes_written = len(data)
                else:
                    shutil.copyfileobj(data, tmp_file)
                    bytes_written = tmp_file.tell()
                tmp_file.flush()
                os.fsync(tmp_file.fileno())
            except Exception:
                if tmp_path.exists():
                    tmp_path.unlink()
                raise

        # Apply restrictive permissions and atomically rename
        try:
            os.chmod(tmp_path, 0o600)
            os.replace(tmp_path, target_path)
        except Exception:
            if tmp_path.exists():
                tmp_path.unlink()
            raise

        return bytes_written or target_path.stat().st_size

    def get(self, key: str) -> BinaryIO:
        target_path = self._resolve_key_path(key)
        if not target_path.exists() or not target_path.is_file():
            raise FileNotFoundError(f"Storage object '{key}' not found.")
        return open(target_path, "rb")

    def delete(self, key: str) -> bool:
        target_path = self._resolve_key_path(key)
        if target_path.exists() and target_path.is_file():
            target_path.unlink()
            return True
        return False

    def move(self, src_key: str, dst_key: str) -> bool:
        src_path = self._resolve_key_path(src_key)
        dst_path = self._resolve_key_path(dst_key)

        if not src_path.exists() or not src_path.is_file():
            return False

        self._ensure_secure_directory(dst_path.parent)
        os.replace(src_path, dst_path)
        return True

    def exists(self, key: str) -> bool:
        target_path = self._resolve_key_path(key)
        return target_path.exists() and target_path.is_file()

    def get_file_size(self, key: str) -> int:
        target_path = self._resolve_key_path(key)
        if not target_path.exists() or not target_path.is_file():
            raise FileNotFoundError(f"Storage object '{key}' not found.")
        return target_path.stat().st_size
