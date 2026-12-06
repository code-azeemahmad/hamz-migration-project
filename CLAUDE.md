# Claude Code Project Instructions

Read and follow `AGENTS.md` as the shared project instruction source.

Before implementation, consult the relevant files under `docs/` and the active item in `project-management/tasks.md`.

Do not assume the proposed architecture is already deployed. Inspect the repository first and report differences between current implementation and target design.

Security-critical rules:
- Enforce authorisation server-side, including record ownership/assignment.
- Keep applicant data and documents private.
- Keep internal notes distinct from applicant-visible communications.
- Never expose secrets or sensitive applicant data in code, browser storage, logs or telemetry.
- Validate uploads and webhook signatures; implement idempotency.
- Use migrations and automated tests.

Do not make unresolved decisions, legal interpretations, public claims or production changes without approval. Update the relevant documentation and project-management records when work changes system behaviour.

AWS rules: the AWS Agent Toolkit rules are in `AGENTS.md` (section between `<!-- BEGIN AWS Agent Toolkit rules -->` and `<!-- END AWS Agent Toolkit rules -->`); project instructions take precedence where they conflict.
