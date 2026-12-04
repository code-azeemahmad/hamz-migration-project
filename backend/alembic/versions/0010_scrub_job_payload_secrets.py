"""0010 scrub plaintext secrets from background job payloads (WP14B SEC-01)

Before WP14B, email verification / password reset links (containing raw bearer tokens)
and decrypted meeting join URLs were stored in plaintext in ``background_jobs.payload_json``
(under both ``template_context`` and a duplicate ``context`` key) and never removed.

This data migration:
1. Removes the redundant ``context`` and ``recipient`` keys from every job (the worker
   reads only ``template_context`` / ``recipient_email``).
2. Removes ``verification_url``, ``reset_url`` and ``join_url`` from ``template_context``
   for jobs already in a terminal state (SENT, FAILED, DEAD_LETTER, CANCELLED).

Jobs still QUEUED/SENDING keep their legacy ``template_context`` so they can be delivered;
the worker scrubs them when they reach a terminal state. New jobs are sealed at enqueue time.

Revision ID: 0010_scrub_job_payload_secrets
Revises: 0009_delivery_status_cancelled
Create Date: 2026-12-04
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0010_scrub_job_payload_secrets"
down_revision: str | Sequence[str] | None = "0009_delivery_status_cancelled"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


STRIP_DUPLICATE_KEYS_SQL = """
UPDATE background_jobs
SET payload_json = payload_json - 'context' - 'recipient'
WHERE payload_json ? 'context' OR payload_json ? 'recipient';
"""

SCRUB_TERMINAL_JOB_SECRETS_SQL = """
UPDATE background_jobs
SET payload_json = jsonb_set(
    payload_json,
    '{template_context}',
    (payload_json -> 'template_context') - 'verification_url' - 'reset_url' - 'join_url'
)
WHERE status IN ('SENT', 'FAILED', 'DEAD_LETTER', 'CANCELLED')
  AND jsonb_typeof(payload_json -> 'template_context') = 'object';
"""


def upgrade() -> None:
    op.execute(STRIP_DUPLICATE_KEYS_SQL)
    op.execute(SCRUB_TERMINAL_JOB_SECRETS_SQL)


def downgrade() -> None:
    # Irreversible by design: scrubbed secrets must not be restored.
    pass
