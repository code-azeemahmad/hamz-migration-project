# Workflow: Review a Change

Review for:
- Requirement and acceptance-criteria coverage
- Architecture consistency and unnecessary complexity
- Authentication, permission and resource ownership checks
- Sensitive-data handling, logging and secrets
- SQL/input validation, upload and webhook security
- Transactionality, idempotency and concurrency
- Timezone correctness
- Test quality and meaningful negative cases
- Migration/deployment/rollback safety
- Documentation and task/progress updates

Report findings by severity with file/line references. Do not approve a change solely because it compiles or looks correct in the UI.
