"""0012 document versions keep their own filename and content type (ODR-008)

With GuardDuty Malware Protection for S3 the malware verdict arrives after upload, so
a new version is promoted later by the worker. The worker needs the version's own
filename and MIME type to update the document's current pointer, and the download path
should serve each historical version with its own type. Both columns are nullable;
older rows fall back to the document's values.

Revision ID: 0012_document_version_file_meta
Revises: 0011_message_thread_indexes
Create Date: 2026-12-04
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0012_document_version_file_meta"
down_revision: str | Sequence[str] | None = "0011_message_thread_indexes"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "document_versions", sa.Column("original_filename", sa.String(255), nullable=True)
    )
    op.add_column("document_versions", sa.Column("content_type", sa.String(128), nullable=True))


def downgrade() -> None:
    op.drop_column("document_versions", "content_type")
    op.drop_column("document_versions", "original_filename")
