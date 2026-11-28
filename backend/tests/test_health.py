from app.core.logging import sanitize_log_payload


def test_health_endpoint(client) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "hamz-backend"


def test_public_meta_enforces_google_only_and_safety_flags(client) -> None:
    response = client.get("/api/v1/public/meta")
    assert response.status_code == 200
    data = response.json()
    assert data["calendar_provider"] == "google_calendar"
    assert data["meeting_provider"] == "google_meet_or_manual"
    assert data["public_uploads_enabled"] is False
    assert data["automated_deletion_enabled"] is False


def test_log_sanitization_redacts_sensitive_keys() -> None:
    payload = {
        "appointment_id": "1234",
        "access_token": "secret-access",
        "refresh_token": "secret-refresh",
        "presigned_url": "https://s3.example/presigned",
        "nested": {"password": "pw", "safe": "ok"},
    }
    sanitized = sanitize_log_payload(payload)
    assert sanitized["appointment_id"] == "1234"
    assert sanitized["access_token"] == "[REDACTED]"
    assert sanitized["refresh_token"] == "[REDACTED]"
    assert sanitized["presigned_url"] == "[REDACTED]"
    assert sanitized["nested"]["password"] == "[REDACTED]"
    assert sanitized["nested"]["safe"] == "ok"
