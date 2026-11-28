from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.core.exceptions import AppError

MIN_PASSWORD_LENGTH = 12
MAX_PASSWORD_LENGTH = 128

# OWASP-aligned Argon2id parameters for interactive authentication
ARGON2ID_HASHER = PasswordHasher(
    time_cost=3,
    memory_cost=65536,
    parallelism=4,
    hash_len=32,
    salt_len=16,
)


def validate_password_strength(password: str) -> None:
    """Enforce baseline password length and character-class requirements."""
    if not isinstance(password, str) or len(password) < MIN_PASSWORD_LENGTH:
        raise AppError(
            code="WEAK_PASSWORD",
            message=f"Password must be at least {MIN_PASSWORD_LENGTH} characters long.",
            status_code=400,
        )
    if len(password) > MAX_PASSWORD_LENGTH:
        raise AppError(
            code="PASSWORD_TOO_LONG",
            message=f"Password must not exceed {MAX_PASSWORD_LENGTH} characters.",
            status_code=400,
        )
    if not password.strip():
        raise AppError(
            code="WEAK_PASSWORD",
            message="Password cannot be whitespace only.",
            status_code=400,
        )
    has_upper = any(ch.isupper() for ch in password)
    has_lower = any(ch.islower() for ch in password)
    has_digit = any(ch.isdigit() for ch in password)
    has_symbol = any(not ch.isalnum() and not ch.isspace() for ch in password)
    if not (has_upper and has_lower and has_digit and has_symbol):
        raise AppError(
            code="WEAK_PASSWORD",
            message="Password must include uppercase, lowercase, digit, and special character.",
            status_code=400,
        )


def hash_password(password: str) -> str:
    """Validate strength and return an Argon2id hash."""
    validate_password_strength(password)
    return ARGON2ID_HASHER.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored Argon2id hash."""
    if not password or not password_hash:
        return False
    try:
        return bool(ARGON2ID_HASHER.verify(password_hash, password))
    except (VerifyMismatchError, InvalidHashError, VerificationError):
        return False


def needs_rehash(password_hash: str) -> bool:
    """Return True if stored hash parameters are outdated."""
    return bool(ARGON2ID_HASHER.check_needs_rehash(password_hash))
