"""Public (browser-facing) URL construction for links sent to users (WP14B SEC-02).

All links embedded in emails must be built here from ``Settings.public_base_url`` so that
no environment ever emits hard-coded ``localhost`` links, and so that route paths stay in
parity with the Next.js App Router pages under ``frontend/app``.
"""

from urllib.parse import urlencode

from app.core.config import get_settings

# Next.js routes (must exist under frontend/app; parity is enforced by tests).
PUBLIC_ROUTES: dict[str, str] = {
    "verify_email": "/verify-email",
    "reset_password": "/reset-password",
    "login": "/login",
    "portal": "/portal",
    "book_consultation": "/book-consultation",
}


def build_public_url(route_key: str, query: dict[str, str] | None = None) -> str:
    """Return an absolute URL for a known public route.

    Raises ``KeyError`` for unknown routes so that typos fail loudly in tests instead of
    producing broken links in production emails.
    """
    path = PUBLIC_ROUTES[route_key]
    url = f"{get_settings().public_base_url}{path}"
    if query:
        url = f"{url}?{urlencode(query)}"
    return url
