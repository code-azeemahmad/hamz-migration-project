import hashlib
import hmac
import secrets


def generate_opaque_token(nbytes: int = 32) -> str:
    """Generate a cryptographically random URL-safe opaque token."""
    return secrets.token_urlsafe(nbytes)


def hash_token(raw_token: str) -> str:
    """Hash an opaque token with SHA-256 for database storage/lookup."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def constant_time_compare_token_hash(raw_token: str | None, stored_hash: str) -> bool:
    """Compare a raw token against its stored SHA-256 hex digest in constant time.

    Supports both single 64-character hashes and 128-character dual hashes
    (current primary hash + grace window previous hash) to safely handle
    concurrent token rotations and in-flight request races.
    """
    if not raw_token or not stored_hash:
        return False
    candidate_hash = hash_token(raw_token)
    if len(stored_hash) == 128:
        current_hash = stored_hash[:64]
        previous_hash = stored_hash[64:]
        match_curr = hmac.compare_digest(candidate_hash, current_hash)
        match_prev = hmac.compare_digest(candidate_hash, previous_hash)
        return bool(match_curr | match_prev)
    return hmac.compare_digest(candidate_hash, stored_hash)
