"""0011 client-staff messaging: thread indexes and body length guard (WP16)

The ``messages`` table was created in 0007 without indexes. WP16 activates
client-staff messaging, which reads threads by case and by applicant ordered by
time, and counts unread messages. This migration adds the supporting indexes and a
CHECK constraint so a message body is never empty or larger than 4000 characters.

Revision ID: 0011_message_thread_indexes
Revises: 0010_scrub_job_payload_secrets
Create Date: 2026-12-04
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0011_message_thread_indexes"
down_revision: str | Sequence[str] | None = "0010_scrub_job_payload_secrets"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index("ix_messages_case_created", "messages", ["case_id", "created_at"])
    op.create_index("ix_messages_applicant_created", "messages", ["applicant_id", "created_at"])
    op.create_check_constraint(
        "ck_messages_body_length",
        "messages",
        "char_length(body) BETWEEN 1 AND 4000",
    )


def downgrade() -> None:
    op.drop_constraint("ck_messages_body_length", "messages", type_="check")
    op.drop_index("ix_messages_applicant_created", table_name="messages")
    op.drop_index("ix_messages_case_created", table_name="messages")
