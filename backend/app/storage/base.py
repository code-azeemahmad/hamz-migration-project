from abc import ABC, abstractmethod
from typing import BinaryIO


class StorageProvider(ABC):
    """Abstract interface for private document and object storage.

    Decouples document lifecycle operations from physical storage mediums
    (e.g. local filesystem, Amazon S3).
    """

    @abstractmethod
    def save(
        self,
        key: str,
        data: BinaryIO | bytes,
        content_type: str = "application/octet-stream",
    ) -> int:
        """Persist object bytes under the specified logical key.

        Returns the number of bytes written.
        """
        ...

    @abstractmethod
    def get(self, key: str) -> BinaryIO:
        """Retrieve a readable binary stream for the specified key.

        Raises FileNotFoundError if object does not exist.
        """
        ...

    @abstractmethod
    def delete(self, key: str) -> bool:
        """Permanently remove an object by key. Returns True if deleted, False if not found."""
        ...

    @abstractmethod
    def move(self, src_key: str, dst_key: str) -> bool:
        """Atomically move/rename an object from src_key to dst_key."""
        ...

    @abstractmethod
    def exists(self, key: str) -> bool:
        """Check whether an object exists under the specified key."""
        ...

    @abstractmethod
    def get_file_size(self, key: str) -> int:
        """Return the size in bytes of the object."""
        ...
