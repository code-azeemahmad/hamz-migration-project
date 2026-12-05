"""0013 request rate limits (HM-031 / SEC-08)

Adds ``rate_limit_events``: a Postgres-backed sliding-window counter for public forms,
registration, password reset, MFA verification and authenticated write routes. Subjects
are stored only as keyed HMACs (no raw IP or email). Additive only, so the previous
application release keeps working on this schema (docs/11 one-release compatibility).

Revision ID: 0013_request_rate_limits
Revises: 0012_document_version_file_meta
Create Date: 2026-12-05
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0013_request_rate_limits"
down_revision: str | Sequence[str] | None = "0012_document_version_file_meta"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "rate_limit_events",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("bucket", sa.String(64), nullable=False),
        sa.Column("key_hash", sa.String(64), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint("char_length(key_hash) = 64", name="ck_rate_limit_events_key_hash"),
    )
    op.create_index(
        "ix_rate_limit_events_bucket_key_time",
        "rate_limit_events",
        ["bucket", "key_hash", "created_at"],
    )
    op.create_index("ix_rate_limit_events_created_at", "rate_limit_events", ["created_at"])
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hamz_app') THEN
                GRANT SELECT, INSERT, DELETE ON rate_limit_events TO hamz_app;
                REVOKE UPDATE ON rate_limit_events FROM hamz_app;
            END IF;
        END
        $$;
        """
    )


def downgrade() -> None:
    op.drop_index("ix_rate_limit_events_created_at", table_name="rate_limit_events")
    op.drop_index("ix_rate_limit_events_bucket_key_time", table_name="rate_limit_events")
    op.drop_table("rate_limit_events")
