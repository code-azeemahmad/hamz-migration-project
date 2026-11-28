import socket
from pathlib import Path
from typing import BinaryIO

from app.scanner.base import ScannerProvider, ScanOutcome, ScanResult


class ClamAVScannerProvider(ScannerProvider):
    """ClamAV daemon (clamd) network/socket scanner adapter.

    Connects via TCP socket (e.g. localhost:3310) using ClamAV's zINSTREAM protocol.
    Fails closed if the daemon is unavailable, timed out, or uncontactable.
    """

    SCANNER_NAME = "ClamAV-Daemon"

    def __init__(
        self,
        host: str = "localhost",
        port: int = 3310,
        timeout: float = 5.0,
    ) -> None:
        self.host = host
        self.port = port
        self.timeout = timeout

    def _stream_to_clamav(self, data: bytes) -> ScanResult:
        try:
            with socket.create_connection((self.host, self.port), timeout=self.timeout) as sock:
                sock.settimeout(self.timeout)
                # ClamAV INSTREAM command
                sock.sendall(b"zINSTREAM\0")

                # Stream chunks in format: <length 4 bytes big-endian><data>
                chunk_size = 2048
                for i in range(0, len(data), chunk_size):
                    chunk = data[i : i + chunk_size]
                    length_bytes = len(chunk).to_bytes(4, byteorder="big")
                    sock.sendall(length_bytes + chunk)

                # Send 0-length chunk to terminate
                sock.sendall((0).to_bytes(4, byteorder="big"))

                # Read response
                response = b""
                while True:
                    part = sock.recv(1024)
                    if not part:
                        break
                    response += part

                resp_str = response.decode("utf-8", errors="replace").strip()
                if "OK" in resp_str:
                    return ScanResult(
                        outcome=ScanOutcome.CLEAN,
                        scanner_name=self.SCANNER_NAME,
                        scanner_version="ClamAV",
                        signature_verified=True,
                        malware_detected=False,
                        result_code="CLEAN",
                        scanned_bytes=len(data),
                        details="ClamAV reported stream OK.",
                    )
                elif "FOUND" in resp_str:
                    # e.g. "stream: Win.Test.EICAR_HDB-1 FOUND"
                    threat = resp_str.split("FOUND")[0].replace("stream:", "").strip()
                    return ScanResult(
                        outcome=ScanOutcome.INFECTED,
                        scanner_name=self.SCANNER_NAME,
                        scanner_version="ClamAV",
                        signature_verified=True,
                        malware_detected=True,
                        result_code="INFECTED_CLAMAV",
                        scanned_bytes=len(data),
                        detected_threat=threat or "ClamAV-Detected-Malware",
                        details=f"ClamAV detected threat: {resp_str}",
                    )
                else:
                    return ScanResult(
                        outcome=ScanOutcome.SCAN_ERROR,
                        scanner_name=self.SCANNER_NAME,
                        scanner_version="ClamAV",
                        signature_verified=False,
                        malware_detected=False,
                        result_code="CLAMAV_UNKNOWN_RESPONSE",
                        scanned_bytes=len(data),
                        details=f"Unexpected ClamAV response: {resp_str}",
                    )
        except (TimeoutError, OSError) as exc:
            # Mandatory FAIL-CLOSED: if scanner is unavailable, file CANNOT be marked clean
            return ScanResult(
                outcome=ScanOutcome.SCAN_ERROR,
                scanner_name=self.SCANNER_NAME,
                scanner_version=None,
                signature_verified=False,
                malware_detected=False,
                result_code="SCANNER_UNAVAILABLE",
                scanned_bytes=len(data),
                details=f"ClamAV daemon at {self.host}:{self.port} unavailable: {exc}",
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
                scanner_version=None,
                signature_verified=False,
                malware_detected=False,
                result_code="FILE_NOT_FOUND",
                scanned_bytes=0,
                details=f"File '{file_path}' does not exist for ClamAV scanning.",
            )
        data = file_path.read_bytes()
        return self._stream_to_clamav(data)

    def scan_stream(
        self,
        stream: BinaryIO,
        filename: str,
        declared_mime: str,
    ) -> ScanResult:
        stream.seek(0)
        data = stream.read()
        stream.seek(0)
        return self._stream_to_clamav(data)
