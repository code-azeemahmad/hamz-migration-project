from abc import ABC, abstractmethod
from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path
from typing import BinaryIO


class ScanOutcome(StrEnum):
    CLEAN = "CLEAN"
    INFECTED = "INFECTED"
    SCAN_ERROR = "SCAN_ERROR"
    REJECTED = "REJECTED"
    # File passed local signature checks; the malware verdict arrives asynchronously
    # (GuardDuty Malware Protection for S3). The file stays quarantined until then.
    PENDING = "PENDING"


@dataclass(frozen=True)
class ScanResult:
    """Outcome and forensic details of a malware and file-signature scan."""

    outcome: ScanOutcome
    scanner_name: str
    scanner_version: str | None
    signature_verified: bool
    malware_detected: bool
    result_code: str
    scanned_bytes: int
    detected_threat: str | None = None
    details: str | None = None

    @property
    def is_clean(self) -> bool:
        return (
            self.outcome == ScanOutcome.CLEAN
            and not self.malware_detected
            and self.signature_verified
        )


class ScannerProvider(ABC):
    """Abstract interface for malware and document signature scanning.

    Decouples document lifecycle operations from specific antivirus engines
    (e.g. local signature heuristics, ClamAV daemon, AWS GuardDuty/Inspector).
    """

    @abstractmethod
    def scan_file(
        self,
        file_path: Path,
        filename: str,
        declared_mime: str,
    ) -> ScanResult:
        """Scan a stored file on disk."""
        ...

    @abstractmethod
    def scan_stream(
        self,
        stream: BinaryIO,
        filename: str,
        declared_mime: str,
    ) -> ScanResult:
        """Scan an in-memory or readable binary stream."""
        ...
