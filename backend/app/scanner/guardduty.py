"""GuardDuty Malware Protection for S3 (ODR-008).

GuardDuty scans each new object under the bucket's `quarantine/` prefix and writes the
verdict to the object tag ``GuardDutyMalwareScanStatus``. Scanning is asynchronous, so:

1. At upload, `GuardDutyS3Scanner` runs the local file-signature and heuristic checks
   synchronously (rejecting mismatched or dangerous files immediately) and otherwise
   returns `ScanOutcome.PENDING`. The document stays quarantined and undownloadable.
2. The worker reads the tag with `GuardDutyVerdictReader` and finalises the document
   (`DocumentService.resolve_pending_scan`). Anything other than an explicit
   ``NO_THREATS_FOUND`` never makes a file available (fail closed).
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path
from typing import BinaryIO, Protocol

from app.scanner.base import ScannerProvider, ScanOutcome, ScanResult
from app.scanner.local_scanner import LocalSignatureAndHeuristicScanner

GUARDDUTY_TAG = "GuardDutyMalwareScanStatus"
SCANNER_NAME = "aws-guardduty-malware-protection-s3"


class Verdict(StrEnum):
    CLEAN = "CLEAN"
    INFECTED = "INFECTED"
    FAILED = "FAILED"  # UNSUPPORTED / ACCESS_DENIED / FAILED or an unknown value
    PENDING = "PENDING"  # no verdict tag yet


@dataclass(frozen=True)
class VerdictResult:
    verdict: Verdict
    raw_status: str | None


class _TagSource(Protocol):
    def get_tags(self, key: str) -> dict[str, str]: ...


class VerdictReader(Protocol):
    def read(self, key: str) -> VerdictResult: ...


class GuardDutyVerdictReader:
    """Maps the GuardDuty object tag to a verdict."""

    _MAP = {
        "NO_THREATS_FOUND": Verdict.CLEAN,
        "THREATS_FOUND": Verdict.INFECTED,
        "UNSUPPORTED": Verdict.FAILED,
        "ACCESS_DENIED": Verdict.FAILED,
        "FAILED": Verdict.FAILED,
    }

    def __init__(self, storage: _TagSource) -> None:
        self._storage = storage

    def read(self, key: str) -> VerdictResult:
        status = self._storage.get_tags(key).get(GUARDDUTY_TAG)
        if status is None:
            return VerdictResult(Verdict.PENDING, None)
        return VerdictResult(self._MAP.get(status, Verdict.FAILED), status)


class GuardDutyS3Scanner(ScannerProvider):
    """Synchronous local checks, then an asynchronous GuardDuty verdict."""

    def __init__(self, max_size_bytes: int) -> None:
        self._local = LocalSignatureAndHeuristicScanner(max_size_bytes=max_size_bytes)

    def _pending_or_local(self, local: ScanResult) -> ScanResult:
        if not local.is_clean:
            return local
        return ScanResult(
            outcome=ScanOutcome.PENDING,
            scanner_name=SCANNER_NAME,
            scanner_version=None,
            signature_verified=True,
            malware_detected=False,
            result_code="PENDING_GUARDDUTY",
            scanned_bytes=local.scanned_bytes,
            details="File signature verified; awaiting GuardDuty malware verdict.",
        )

    def scan_file(self, file_path: Path, filename: str, declared_mime: str) -> ScanResult:
        return self._pending_or_local(self._local.scan_file(file_path, filename, declared_mime))

    def scan_stream(self, stream: BinaryIO, filename: str, declared_mime: str) -> ScanResult:
        return self._pending_or_local(self._local.scan_stream(stream, filename, declared_mime))
