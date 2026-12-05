"""Safe handling of user-supplied file names (Phase 7, WP7.5).

Uploaded names are shown back to applicants and staff and sent in Content-Disposition, so
they must not carry control/format characters (CR/LF header injection, right-to-left
override extension spoofing, zero-width characters) or header metacharacters.
"""

from __future__ import annotations

import unicodedata
from urllib.parse import quote

# Header metacharacters and characters Windows refuses in file names.
_REPLACED = set('"\\/;:*?<>|')
_DROPPED_CATEGORIES = {"Cc", "Cf", "Cs", "Co", "Cn", "Zl", "Zp"}


def sanitize_filename(raw: str) -> str:
    """Return a display-safe file name. The extension (validated elsewhere) is preserved."""
    name = unicodedata.normalize("NFC", raw).strip()
    out: list[str] = []
    for ch in name:
        if unicodedata.category(ch) in _DROPPED_CATEGORIES:
            continue
        out.append("_" if ch in _REPLACED else ch)
    return " ".join("".join(out).split())  # collapse runs of whitespace


def content_disposition(filename: str, disposition: str = "attachment") -> str:
    """RFC 6266 header: ASCII fallback plus RFC 5987 ``filename*`` for the real name."""
    safe = sanitize_filename(filename) or "download"
    ascii_fallback = (
        unicodedata.normalize("NFKD", safe).encode("ascii", "ignore").decode("ascii") or "download"
    )
    ascii_fallback = ascii_fallback.replace("%", "_")
    header = f'{disposition}; filename="{ascii_fallback}"'
    if ascii_fallback != safe:
        header += f"; filename*=UTF-8''{quote(safe, safe='')}"
    return header
