from app.integrations.meetings.base import MeetingLinkResult, MeetingProvider


class MockGoogleMeetAdapter(MeetingProvider):
    """Local-only mocked Google Meet generator supporting permission-denied manual fallback."""

    def __init__(self, *, meet_permitted: bool = True) -> None:
        self._meet_permitted = meet_permitted

    def create_meeting_link(
        self, *, appointment_id: str, manual_url: str | None = None
    ) -> MeetingLinkResult:
        if manual_url:
            return MeetingLinkResult(
                provider="MANUAL",
                join_url=manual_url,
                is_manual_fallback=True,
                reason="manual_override_supplied",
            )
        if not self._meet_permitted:
            return MeetingLinkResult(
                provider="MANUAL",
                join_url=None,
                is_manual_fallback=True,
                reason="google_meet_permission_unavailable",
            )
        suffix = appointment_id.replace("-", "")[:10]
        return MeetingLinkResult(
            provider="GOOGLE_MEET",
            join_url=f"https://meet.google.com/mock-{suffix[:3]}-{suffix[3:7]}-{suffix[7:]}",
            is_manual_fallback=False,
        )
