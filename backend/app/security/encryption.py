"""Application-layer secret encryption (MFA secrets, meeting links, sealed outbox context).

WP14D (SEC-05): a versioned Fernet key ring (``MultiFernet``). The first key encrypts; any
key in the ring decrypts. Rotation re-encrypts existing ciphertext with the first key, so a
key can be retired without losing data (``scripts/rotate_encryption_keys.py``,
docs/13-production-runbook.md). Keys come from ``Settings.fernet_keys()`` (Parameter Store
SecureString ``ENCRYPTION_KEYS`` in production) and are validated at startup.
"""

from typing import Protocol

from cryptography.fernet import Fernet, InvalidToken, MultiFernet

from app.core.config import get_settings
from app.core.exceptions import AppError


class SecretEncryptor(Protocol):
    """Encryption abstraction for application secrets stored in the database."""

    def encrypt(self, plaintext: str) -> str: ...
    def decrypt(self, ciphertext: str) -> str: ...


class KeyRingEncryptor:
    """Fernet key ring: encrypt with the newest key, decrypt with any, rotate to the newest."""

    def __init__(self, key: str | None = None, keys: list[str] | None = None) -> None:
        if keys is None:
            keys = [key] if key is not None else get_settings().fernet_keys()
        try:
            self._fernets = [Fernet(k.encode("utf-8")) for k in keys]
            if not self._fernets:
                raise ValueError("empty key ring")
            self._ring = MultiFernet(self._fernets)
        except Exception as exc:
            raise AppError(
                code="INVALID_ENCRYPTION_KEY",
                message="Invalid encryption key configuration.",
                status_code=500,
            ) from exc

    @property
    def key_count(self) -> int:
        return len(self._fernets)

    def encrypt(self, plaintext: str) -> str:
        return self._ring.encrypt(plaintext.encode("utf-8")).decode("utf-8")

    def decrypt(self, ciphertext: str) -> str:
        try:
            return self._ring.decrypt(ciphertext.encode("utf-8")).decode("utf-8")
        except InvalidToken as exc:
            raise AppError(
                code="DECRYPTION_FAILED",
                message="Unable to decrypt protected secret.",
                status_code=500,
            ) from exc

    def is_current(self, ciphertext: str) -> bool:
        """True if the newest key already decrypts this ciphertext (no rotation needed)."""
        try:
            self._fernets[0].decrypt(ciphertext.encode("utf-8"))
        except InvalidToken:
            return False
        return True

    def rotate(self, ciphertext: str) -> str:
        """Re-encrypt with the newest key. Raises DECRYPTION_FAILED if no key can read it."""
        try:
            return self._ring.rotate(ciphertext.encode("utf-8")).decode("utf-8")
        except InvalidToken as exc:
            raise AppError(
                code="DECRYPTION_FAILED",
                message="Unable to decrypt protected secret.",
                status_code=500,
            ) from exc


# Backwards-compatible name used across services, scripts and tests.
LocalFernetEncryptor = KeyRingEncryptor
