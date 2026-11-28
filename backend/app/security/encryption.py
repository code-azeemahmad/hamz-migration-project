from typing import Protocol

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import get_settings
from app.core.exceptions import AppError


class SecretEncryptor(Protocol):
    """Encryption abstraction (local Fernet in dev; AWS KMS envelope encryption in prod)."""

    def encrypt(self, plaintext: str) -> str: ...
    def decrypt(self, ciphertext: str) -> str: ...


class LocalFernetEncryptor:
    """Local-only symmetric encryption via Fernet. NOT equivalent to production AWS KMS."""

    def __init__(self, key: str | None = None) -> None:
        raw_key = key or get_settings().local_encryption_key
        try:
            self._fernet = Fernet(raw_key.encode("utf-8"))
        except Exception as exc:
            raise AppError(
                code="INVALID_ENCRYPTION_KEY",
                message="Invalid local encryption key configuration.",
                status_code=500,
            ) from exc

    def encrypt(self, plaintext: str) -> str:
        return self._fernet.encrypt(plaintext.encode("utf-8")).decode("utf-8")

    def decrypt(self, ciphertext: str) -> str:
        try:
            return self._fernet.decrypt(ciphertext.encode("utf-8")).decode("utf-8")
        except InvalidToken as exc:
            raise AppError(
                code="DECRYPTION_FAILED",
                message="Unable to decrypt protected secret.",
                status_code=500,
            ) from exc
