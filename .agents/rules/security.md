# Security Rule

Follow `docs/07-security-requirements.md`, `docs/06-rbac-permission-matrix.md` and `docs/10-data-residency-compliance.md`.

- Deny by default; enforce server-side RBAC and resource ownership.
- Prevent IDOR/BOLA, mass assignment, CSRF, XSS, injection and SSRF.
- Keep applicant records, internal notes and S3 documents private.
- Validate and scan uploads before availability.
- Verify webhook signatures and idempotency.
- Never expose or log secrets, tokens, personal documents or presigned URLs.
- Add negative security tests for every sensitive workflow.
