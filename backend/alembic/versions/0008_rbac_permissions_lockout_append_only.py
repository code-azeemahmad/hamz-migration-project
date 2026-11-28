"""0008 rbac permissions lockout and append-only privileges

Revision ID: 0008_rbac_lockout_append_only
Revises: 0007_communications_audit_jobs
Create Date: 2026-11-28
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0008_rbac_lockout_append_only"
down_revision: str | Sequence[str] | None = "0007_communications_audit_jobs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

PERMISSIONS: tuple[tuple[str, str], ...] = (
    ("enquiry:read", "Read enquiries"),
    ("enquiry:manage", "Update enquiry triage status and assignment"),
    ("enquiry:convert", "Convert enquiry into applicant/case"),
    ("applicant:read", "Read applicant profile"),
    ("applicant:create", "Create applicant profile"),
    ("applicant:update", "Update applicant profile"),
    ("applicant:assign", "Assign consultant to applicant"),
    ("case:read", "Read case record"),
    ("case:create", "Create case record"),
    ("case:manage", "Manage case workflow and assignments"),
    ("case:publish_client_status", "Update client-visible case status"),
    ("task:read", "Read staff tasks"),
    ("task:manage", "Create and update staff tasks"),
    ("internal_note:read", "Read staff-only internal notes"),
    ("internal_note:manage", "Create and update staff-only internal notes"),
    ("message:read", "Read applicant-visible message thread"),
    ("message:send", "Send applicant-visible messages"),
    ("document:request", "Create and manage document requests"),
    ("document:upload", "Initialize and upload documents"),
    ("document:read", "Read document metadata"),
    ("document:download", "Request presigned document download"),
    ("document:review", "Accept or reject uploaded documents"),
    ("document:archive", "Archive or supersede documents"),
    ("appointment:read", "Read appointments"),
    ("appointment:manage", "Create or cancel appointments"),
    ("appointment:reschedule", "Reschedule appointments"),
    ("user:read", "Read user accounts"),
    ("user:manage", "Create, disable, or update user accounts"),
    ("role:assign", "Assign or revoke user roles"),
    ("settings:manage", "Manage system settings"),
    ("audit:read", "Read append-only audit logs"),
    ("report:read", "Read operational reports"),
)

ROLE_PERMISSIONS_MAP: dict[str, tuple[str, ...]] = {
    "super_admin": tuple(code for code, _ in PERMISSIONS),
    "consultant": (
        "enquiry:read",
        "enquiry:manage",
        "enquiry:convert",
        "applicant:read",
        "applicant:create",
        "applicant:update",
        "case:read",
        "case:create",
        "case:manage",
        "case:publish_client_status",
        "task:read",
        "task:manage",
        "internal_note:read",
        "internal_note:manage",
        "message:read",
        "message:send",
        "document:request",
        "document:upload",
        "document:read",
        "document:download",
        "document:review",
        "appointment:read",
        "appointment:manage",
        "appointment:reschedule",
        "report:read",
    ),
    "operations_staff": (
        "enquiry:read",
        "enquiry:manage",
        "enquiry:convert",
        "applicant:read",
        "applicant:create",
        "applicant:update",
        "case:read",
        "task:read",
        "task:manage",
        "message:read",
        "message:send",
        "document:request",
        "document:read",
        "appointment:read",
        "appointment:manage",
        "appointment:reschedule",
    ),
    "document_manager": (
        "applicant:read",
        "case:read",
        "task:read",
        "document:request",
        "document:upload",
        "document:read",
        "document:download",
        "document:review",
        "document:archive",
    ),
    "applicant": (
        "applicant:read",
        "applicant:update",
        "case:read",
        "message:read",
        "message:send",
        "document:upload",
        "document:read",
        "document:download",
        "appointment:read",
        "appointment:manage",
        "appointment:reschedule",
    ),
}


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "failed_login_count",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
    )
    op.add_column(
        "users",
        sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_check_constraint(
        "ck_users_failed_login_count_non_negative",
        "users",
        "failed_login_count >= 0",
    )

    for code, description in PERMISSIONS:
        op.execute(
            sa.text(
                """
                INSERT INTO permissions (code, description)
                VALUES (:code, :description)
                ON CONFLICT (code) DO NOTHING
                """
            ).bindparams(code=code, description=description)
        )

    for role_code, perm_codes in ROLE_PERMISSIONS_MAP.items():
        for perm_code in perm_codes:
            op.execute(
                sa.text(
                    """
                    INSERT INTO role_permissions (role_id, permission_id)
                    SELECT r.id, p.id
                    FROM roles r
                    JOIN permissions p ON p.code = :perm_code
                    WHERE r.code = :role_code
                    ON CONFLICT (role_id, permission_id) DO NOTHING
                    """
                ).bindparams(role_code=role_code, perm_code=perm_code)
            )

    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hamz_app') THEN
                REVOKE UPDATE, DELETE ON document_access_logs FROM hamz_app;
                REVOKE UPDATE, DELETE ON consent_records FROM hamz_app;
            END IF;
        END
        $$;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hamz_app') THEN
                GRANT UPDATE, DELETE ON document_access_logs TO hamz_app;
                GRANT UPDATE, DELETE ON consent_records TO hamz_app;
            END IF;
        END
        $$;
        """
    )

    op.execute(
        sa.text(
            """
            DELETE FROM role_permissions
            WHERE permission_id IN (
                SELECT id FROM permissions WHERE code = ANY(:codes)
            )
            """
        ).bindparams(codes=[code for code, _ in PERMISSIONS])
    )
    op.execute(
        sa.text("DELETE FROM permissions WHERE code = ANY(:codes)").bindparams(
            codes=[code for code, _ in PERMISSIONS]
        )
    )

    op.drop_constraint("ck_users_failed_login_count_non_negative", "users", type_="check")
    op.drop_column("users", "locked_until")
    op.drop_column("users", "failed_login_count")
