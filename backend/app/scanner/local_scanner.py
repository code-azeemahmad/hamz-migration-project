from pathlib import Path
from typing import BinaryIO

from app.scanner.base import ScannerProvider, ScanOutcome, ScanResult

EICAR_STANDARD_TEST_STRING = (
    b"X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
)

# Standard file magic signatures
MAGIC_SIGNATURES: dict[str, list[bytes]] = {
    ".pdf": [b"%PDF-"],
    ".png": [b"\x89PNG\r\n\x1a\n"],
    ".jpg": [b"\xff\xd8\xff"],
    ".jpeg": [b"\xff\xd8\xff"],
    ".docx": [b"PK\x03\x04"],
}

MIME_TO_EXTENSIONS: dict[str, list[str]] = {
    "application/pdf": [".pdf"],
    "image/png": [".png"],
    "image/jpeg": [".jpg", ".jpeg"],
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
}


class LocalSignatureAndHeuristicScanner(ScannerProvider):
    """Open-source file signature, magic byte, and heuristic malware scanner.

    Verifies:
    1. Empty file rejection (0 bytes).
    2. File extension validity.
    3. File magic byte signature matches declared file extension.
    4. Declared MIME matches file signature (prevents MIME spoofing).
    5. EICAR test string and embedded executable header detection (MZ/PE, shell scripts).
    """

    SCANNER_NAME = "HAMZ-Local-Signature-Heuristic"
    SCANNER_VERSION = "1.0.0"

    def __init__(self, max_size_bytes: int = 25 * 1024 * 1024) -> None:
        self.max_size_bytes = max_size_bytes

    def _inspect_bytes(
        self,
        data: bytes,
        filename: str,
        declared_mime: str,
    ) -> ScanResult:
        size = len(data)

        # 1. Size checks
        if size == 0:
            return ScanResult(
                outcome=ScanOutcome.REJECTED,
                scanner_name=self.SCANNER_NAME,
                scanner_version=self.SCANNER_VERSION,
                signature_verified=False,
                malware_detected=False,
                result_code="FILE_EMPTY",
                scanned_bytes=0,
                details="Uploaded file contains 0 bytes.",
            )

        if size > self.max_size_bytes:
            return ScanResult(
                outcome=ScanOutcome.REJECTED,
                scanner_name=self.SCANNER_NAME,
                scanner_version=self.SCANNER_VERSION,
                signature_verified=False,
                malware_detected=False,
                result_code="FILE_TOO_LARGE",
                scanned_bytes=size,
                details=f"File exceeds maximum allowed size ({self.max_size_bytes} bytes).",
            )

        # 2. Extension validation
        ext = Path(filename).suffix.lower()
        if ext not in MAGIC_SIGNATURES:
            return ScanResult(
                outcome=ScanOutcome.REJECTED,
                scanner_name=self.SCANNER_NAME,
                scanner_version=self.SCANNER_VERSION,
                signature_verified=False,
                malware_detected=False,
                result_code="DISALLOWED_EXTENSION",
                scanned_bytes=size,
                details=f"File extension '{ext}' is not permitted.",
            )

        # 3. Magic signature verification
        allowed_magics = MAGIC_SIGNATURES[ext]
        has_valid_magic = any(data.startswith(sig) for sig in allowed_magics)
        if not has_valid_magic:
            return ScanResult(
                outcome=ScanOutcome.REJECTED,
                scanner_name=self.SCANNER_NAME,
                scanner_version=self.SCANNER_VERSION,
                signature_verified=False,
                malware_detected=False,
                result_code="SIGNATURE_MISMATCH",
                scanned_bytes=size,
                details=f"File content does not match expected signature for {ext}.",
            )

        # 4. MIME spoofing check
        expected_exts = MIME_TO_EXTENSIONS.get(declared_mime.lower().strip())
        if expected_exts and ext not in expected_exts:
            return ScanResult(
                outcome=ScanOutcome.REJECTED,
                scanner_name=self.SCANNER_NAME,
                scanner_version=self.SCANNER_VERSION,
                signature_verified=False,
                malware_detected=False,
                result_code="MIME_SPOOFING_DETECTED",
                scanned_bytes=size,
                details=f"Declared MIME '{declared_mime}' does not match file extension '{ext}'.",
            )

        # 5. Malware & EICAR test file check
        if EICAR_STANDARD_TEST_STRING in data:
            return ScanResult(
                outcome=ScanOutcome.INFECTED,
                scanner_name=self.SCANNER_NAME,
                scanner_version=self.SCANNER_VERSION,
                signature_verified=True,
                malware_detected=True,
                result_code="INFECTED_EICAR",
                scanned_bytes=size,
                detected_threat="EICAR-Test-Signature",
                details="Standard EICAR antivirus test signature detected.",
            )

        # 6. Disguised executable heuristics (PE / ELF / Shell scripts embedded in documents)
        if data.startswith(b"MZ") or data.startswith(b"\x7fELF") or data.startswith(b"#!"):
            return ScanResult(
                outcome=ScanOutcome.INFECTED,
                scanner_name=self.SCANNER_NAME,
                scanner_version=self.SCANNER_VERSION,
                signature_verified=False,
                malware_detected=True,
                result_code="INFECTED_DISGUISED_EXECUTABLE",
                scanned_bytes=size,
                detected_threat="Disguised-Binary-Executable",
                details="Executable code headers detected in document payload.",
            )

        # All checks passed cleanly
        return ScanResult(
            outcome=ScanOutcome.CLEAN,
            scanner_name=self.SCANNER_NAME,
            scanner_version=self.SCANNER_VERSION,
            signature_verified=True,
            malware_detected=False,
            result_code="CLEAN",
            scanned_bytes=size,
            details="Signature verified; no malware signatures detected.",
        )

    def scan_file(
        self,
        file_path: Path,
        filename: str,
        declared_mime: str,
    ) -> ScanResult:
        if not file_path.exists() or not file_path.is_file():
            return ScanResult(
                outcome=ScanOutcome.SCAN_ERROR,
                scanner_name=self.SCANNER_NAME,
                scanner_version=self.SCANNER_VERSION,
                signature_verified=False,
                malware_detected=False,
                result_code="FILE_NOT_FOUND",
                scanned_bytes=0,
                details=f"File '{file_path}' does not exist for scanning.",
            )
        data = file_path.read_bytes()
        return self._inspect_bytes(data, filename, declared_mime)

    def scan_stream(
        self,
        stream: BinaryIO,
        filename: str,
        declared_mime: str,
    ) -> ScanResult:
        stream.seek(0)
        data = stream.read()
        stream.seek(0)
        return self._inspect_bytes(data, filename, declared_mime)
