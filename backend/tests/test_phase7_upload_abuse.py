"""Phase 7 upload abuse regression suite (WP7.5). Synthetic files only.

Exercises the applicant upload path end-to-end (BFF-equivalent request -> FastAPI ->
validation -> scanner -> storage) with hostile inputs, and checks that downloads cannot be
turned into a different file type through the stored filename.
"""

from __future__ import annotations

import io
import zipfile
from typing import Any

import pytest

from app.core.config import get_settings
from app.main import create_app
from app.scanner.local_scanner import EICAR_STANDARD_TEST_STRING
from tests.phase7_support import MIGRATION_URL, World, build_world
from tests.test_wp11_documents import VALID_PDF_BYTES

pytestmark = pytest.mark.skipif(not MIGRATION_URL, reason="MIGRATION_DATABASE_URL not set")

UPLOAD = "/api/v1/applicant/documents/upload"


def _parsed_disposition(header: str) -> tuple[str | None, set[str]]:
    """Parse Content-Disposition like a client: (effective filename, parameter names)."""
    from email.message import Message

    msg = Message()
    msg["content-disposition"] = header
    params = {k.lower() for k, _ in msg.get_params(header="content-disposition") or []}
    return msg.get_filename(), params


@pytest.fixture(scope="module")
def world() -> World:
    return build_world(create_app())


def _upload(world: World, name: str, data: bytes, mime: str = "application/pdf") -> Any:
    return world.client.post(
        UPLOAD,
        headers=world.headers["applicant"],
        data={"category": "IDENTITY"},
        files={"file": (name, data, mime)},
    )


@pytest.mark.parametrize(
    ("name", "data", "mime", "expected"),
    [
        ("empty.pdf", b"", "application/pdf", {400}),
        ("tool.exe", b"MZ\x90\x00" + b"\x00" * 64, "application/octet-stream", {400, 422}),
        ("script.pdf.sh", b"#!/bin/sh\necho hi\n", "application/pdf", {400, 422}),
        ("fake.pdf", b"<html><script>alert(1)</script></html>", "application/pdf", {400, 422}),
        ("image.png", VALID_PDF_BYTES, "image/png", {400, 422}),  # magic/extension mismatch
        ("doc.pdf", VALID_PDF_BYTES, "image/png", {400, 422}),  # declared MIME spoof
        ("page.html", b"<html></html>", "text/html", {400, 422}),
        ("vector.svg", b"<svg xmlns='http://www.w3.org/2000/svg'/>", "image/svg+xml", {400, 422}),
        ("../../etc/passwd.pdf", VALID_PDF_BYTES, "application/pdf", {400, 422}),
        ("..\\..\\boot.pdf", VALID_PDF_BYTES, "application/pdf", {400, 422}),
        # Clients percent-encode NUL in multipart names; acceptable if no NUL is stored.
        ("nul\x00byte.pdf", VALID_PDF_BYTES, "application/pdf", {201, 400, 422}),
        ("x" * 300 + ".pdf", VALID_PDF_BYTES, "application/pdf", {400, 422}),
        ("eicar.pdf", b"%PDF-1.4\n" + EICAR_STANDARD_TEST_STRING, "application/pdf", {400, 422}),
    ],
    ids=[
        "empty",
        "exe",
        "shell-double-ext",
        "html-as-pdf",
        "pdf-as-png",
        "mime-spoof",
        "html",
        "svg",
        "traversal-posix",
        "traversal-windows",
        "nul-byte",
        "overlong-name",
        "eicar",
    ],
)
def test_hostile_uploads_are_rejected(
    world: World, name: str, data: bytes, mime: str, expected: set[int]
) -> None:
    res = _upload(world, name, data, mime)
    assert res.status_code in expected, f"{name!r} -> {res.status_code} {res.text}"
    if res.status_code == 201:
        assert "\x00" not in res.json()["original_filename"]


def test_oversized_upload_is_rejected_before_storage(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "max_upload_size_bytes", 1024)
    res = _upload(world, "big.pdf", VALID_PDF_BYTES + b"0" * 4096)
    assert res.status_code == 413
    assert res.json()["error"]["code"] == "FILE_TOO_LARGE"


def test_polyglot_pdf_is_served_only_as_an_inert_attachment(world: World) -> None:
    """A file that is both a valid PDF prefix and HTML must never be rendered by the browser."""
    polyglot = VALID_PDF_BYTES + b"\n<html><script>alert(document.domain)</script></html>"
    up = _upload(world, "polyglot.pdf", polyglot)
    if up.status_code != 201:
        pytest.skip(f"polyglot rejected at upload ({up.status_code}); stricter than required")
    doc_id = up.json()["id"]
    dl = world.client.get(
        f"/api/v1/applicant/documents/{doc_id}/download", headers=world.headers["applicant"]
    )
    assert dl.status_code == 200
    assert dl.headers["content-type"].startswith("application/pdf")
    assert dl.headers["content-disposition"].startswith("attachment")
    assert dl.headers["x-content-type-options"] == "nosniff"
    assert "no-store" in dl.headers["cache-control"]


@pytest.mark.parametrize(
    "name",
    [
        "x\"; filename*=UTF-8''evil.html; a=\"b.pdf",
        'quote".pdf',
        "semi;colon.pdf",
        "tab\tname.pdf",
        "line\r\nX-Injected: 1.pdf",
        "unicode-‮cod.pdf",  # right-to-left override (spoofs the visible extension)
        "visa-été-ملف.pdf",  # legitimate non-ASCII name
    ],
    ids=["disposition-injection", "quote", "semicolon", "tab", "crlf", "rtl-override", "unicode"],
)
def test_download_filename_cannot_inject_or_change_type(world: World, name: str) -> None:
    up = _upload(world, name, VALID_PDF_BYTES)
    if up.status_code in (400, 422):
        return  # rejected outright: acceptable
    assert up.status_code == 201, up.text
    stored = up.json()["original_filename"]
    assert stored.endswith(".pdf")
    for ch in ('"', "\r", "\n", "\t", "\x00", "‮", ";"):
        assert ch not in stored, f"unsafe character {ch!r} kept in {stored!r}"

    dl = world.client.get(
        f"/api/v1/applicant/documents/{up.json()['id']}/download",
        headers=world.headers["applicant"],
    )
    assert dl.status_code == 200
    disposition = dl.headers["content-disposition"]
    assert disposition.startswith("attachment;")
    assert "x-injected" not in {k.lower() for k in dl.headers}
    effective, params = _parsed_disposition(disposition)
    assert params <= {"attachment", "filename", "filename*"}, params
    assert effective is not None and effective.endswith(".pdf"), effective


def test_zip_renamed_to_docx_is_accepted_only_as_opaque_attachment(world: World) -> None:
    """DOCX is a ZIP container: the local scanner checks the ZIP magic only. Production relies
    on GuardDuty Malware Protection for S3 for content scanning (ODR-008). Record behaviour."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("payload.txt", "not a word document")
    res = _upload(
        world,
        "letter.docx",
        buf.getvalue(),
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    assert res.status_code in (201, 400, 422)
    if res.status_code == 201:
        dl = world.client.get(
            f"/api/v1/applicant/documents/{res.json()['id']}/download",
            headers=world.headers["applicant"],
        )
        assert dl.headers["content-disposition"].startswith("attachment")
        assert dl.headers["x-content-type-options"] == "nosniff"


def test_raw_quote_and_crlf_in_multipart_name_cannot_reach_headers(world: World) -> None:
    """Browsers escape quotes in multipart names, but a raw client need not. Build the body
    by hand so the hostile bytes reach the server unescaped."""
    boundary = "phase7boundary"
    name = "x\"; filename*=UTF-8''evil.html; a=\"b.pdf"
    body = (
        (
            f"--{boundary}\r\n"
            'Content-Disposition: form-data; name="category"\r\n\r\nIDENTITY\r\n'
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="file"; filename="{name}"\r\n'
            "Content-Type: application/pdf\r\n\r\n"
        ).encode()
        + VALID_PDF_BYTES
        + f"\r\n--{boundary}--\r\n".encode()
    )
    headers = {
        **world.headers["applicant"],
        "Content-Type": f"multipart/form-data; boundary={boundary}",
    }
    res = world.client.post(UPLOAD, headers=headers, content=body)
    if res.status_code != 201:
        assert res.status_code in (400, 422), res.text
        return
    dl = world.client.get(
        f"/api/v1/applicant/documents/{res.json()['id']}/download",
        headers=world.headers["applicant"],
    )
    effective, params = _parsed_disposition(dl.headers["content-disposition"])
    assert params <= {"attachment", "filename", "filename*"}, params
    assert effective is not None and effective.endswith(".pdf"), effective


def test_content_disposition_helper() -> None:
    from app.core.filenames import content_disposition, sanitize_filename

    assert content_disposition("passport.pdf") == 'attachment; filename="passport.pdf"'
    unicode_header = content_disposition("visa-été.pdf")
    assert unicode_header.startswith("attachment; filename=\"visa-ete.pdf\"; filename*=UTF-8''")
    assert unicode_header.isascii()
    assert sanitize_filename("a‮gpj.pdf") == "agpj.pdf"
    assert sanitize_filename('evil"; x=.pdf') == "evil__ x=.pdf"
    assert sanitize_filename("line\r\nbreak.pdf") == "linebreak.pdf"
