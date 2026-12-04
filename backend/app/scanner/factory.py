from pathlib import Path
from typing import BinaryIO

from app.core.config import get_settings
from app.scanner.base import ScannerProvider, ScanOutcome, ScanResult
from app.scanner.clamav import ClamAVScannerProvider
from app.scanner.local_scanner import LocalSignatureAndHeuristicScanner


class MockConfigurableTestScanner(ScannerProvider):
    """Test scanner provider supporting controlled error injection for automated tests."""

    SCANNER_NAME = "HAMZ-Mock-Test-Scanner"

    def __init__(
        self,
        forced_outcome: ScanOutcome | None = None,
        forced_code: str = "TEST_FORCED",
        raise_exception: bool = False,
    ) -> None:
        self.forced_outcome = forced_outcome
        self.forced_code = forced_code
        self.raise_exception = raise_exception
        self._delegate = LocalSignatureAndHeuristicScanner()

    def scan_file(self, file_path: Path, filename: str, declared_mime: str) -> ScanResult:
        if self.raise_exception:
            raise RuntimeError("Simulated scanner crash exception")
        if self.forced_outcome is not None:
            size = file_path.stat().st_size if file_path.exists() else 0
            is_infected = self.forced_outcome == ScanOutcome.INFECTED
            return ScanResult(
                outcome=self.forced_outcome,
                scanner_name=self.SCANNER_NAME,
                scanner_version="Test-1.0",
                signature_verified=not is_infected and self.forced_outcome == ScanOutcome.CLEAN,
                malware_detected=is_infected,
                result_code=self.forced_code,
                scanned_bytes=size,
                detected_threat="Forced-Test-Threat" if is_infected else None,
                details="Mock injected scanner response.",
            )
        return self._delegate.scan_file(file_path, filename, declared_mime)

    def scan_stream(self, stream: BinaryIO, filename: str, declared_mime: str) -> ScanResult:
        if self.raise_exception:
            raise RuntimeError("Simulated scanner crash exception")
        if self.forced_outcome is not None:
            stream.seek(0, 2)
            size = stream.tell()
            stream.seek(0)
            is_infected = self.forced_outcome == ScanOutcome.INFECTED
            return ScanResult(
                outcome=self.forced_outcome,
                scanner_name=self.SCANNER_NAME,
                scanner_version="Test-1.0",
                signature_verified=not is_infected and self.forced_outcome == ScanOutcome.CLEAN,
                malware_detected=is_infected,
                result_code=self.forced_code,
                scanned_bytes=size,
                detected_threat="Forced-Test-Threat" if is_infected else None,
                details="Mock injected scanner response.",
            )
        return self._delegate.scan_stream(stream, filename, declared_mime)


def get_scanner() -> ScannerProvider:
    """Factory creating configured ScannerProvider based on settings."""
    settings = get_settings()
    mode = settings.scanner_mode

    if mode == "clamav":
        return ClamAVScannerProvider(
            host=settings.clamav_host,
            port=settings.clamav_port,
            timeout=settings.clamav_timeout_seconds,
        )
    elif mode == "test":
        return MockConfigurableTestScanner()
    elif mode == "guardduty_s3":
        from app.scanner.guardduty import GuardDutyS3Scanner

        return GuardDutyS3Scanner(max_size_bytes=settings.max_upload_size_bytes)
    else:
        # Default local open-source signature and heuristic scanner
        return LocalSignatureAndHeuristicScanner(max_size_bytes=settings.max_upload_size_bytes)
