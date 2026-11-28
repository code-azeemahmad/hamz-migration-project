from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class MeetingLinkResult:
    provider: str
    join_url: str | None
    is_manual_fallback: bool
    reason: str | None = None


class MeetingProvider(Protocol):
    """Contract for automatic Google Meet link generation with manual fallback (Option C)."""

    def create_meeting_link(
        self, *, appointment_id: str, manual_url: str | None = None
    ) -> MeetingLinkResult: ...
