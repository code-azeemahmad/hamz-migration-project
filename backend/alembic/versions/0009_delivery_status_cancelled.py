"""0009 add CANCELLED to delivery_status_enum

Revision ID: 0009_delivery_status_cancelled
Revises: 0008_rbac_lockout_append_only
Create Date: 2026-11-29
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0009_delivery_status_cancelled"
down_revision: str | Sequence[str] | None = "0008_rbac_lockout_append_only"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Use autocommit block because ALTER TYPE ... ADD VALUE cannot run inside an active transaction in PostgreSQL
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE delivery_status_enum ADD VALUE IF NOT EXISTS 'CANCELLED';")


def downgrade() -> None:
    # PostgreSQL does not support removing values from an existing enum type without recreating it
    pass
