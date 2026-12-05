# Phase 7 risk acceptance: sign-off form

**Status: NOT SIGNED.** This is a template. The Phase 7 exit gate (roadmap) needs the owner to complete it.

Written for the project owner. For each residual risk in `risk-register.md` §B, tick one box and give a reason where asked. A risk marked "Do not accept" keeps Phase 7 open until it is treated.

Signing this form does not approve public launch, real applicant data or AWS spend. Those still need ODR-007 and the legal items (LBV-09–14).

| ID | Risk (short) | Accept as is | Accept with condition (write it) | Do not accept / treat first |
|---|---|---|---|---|
| R-01 | Legal and privacy review not done | n/a | n/a | ☐ (required) |
| R-02 | No external pen test or DAST | ☐ reason: | ☐ | ☐ |
| R-03 | AWS recovery drills not yet run | n/a | ☐ before go-live | ☐ |
| R-04 | Load capacity on AWS unknown; PROPOSED targets | ☐ | ☐ targets: | ☐ |
| R-05 | Single AZ, single host, no staging | ☐ | ☐ | ☐ |
| R-06 | No cross-Region DR | ☐ | ☐ | ☐ |
| R-07 | Ops staff and document managers see all applicants | ☐ (docs/06 to be updated) | ☐ | ☐ build role assignment |
| R-08 | Session idle timeout and `__Host-` prefix | ☐ | ☐ idle timeout: ___ min | ☐ |
| R-09 | Applicant MFA optional | ☐ | ☐ | ☐ require at launch |
| R-10 | SSE-KMS only, no app-key rotation | ☐ | ☐ | ☐ |
| R-11 | GitHub Actions not pinned | n/a | ☐ fix before deploy role | ☐ |
| R-12 | Unkeyed IP hashes | n/a | ☐ fix before real data | ☐ |
| R-13 | Caddy runs as root (caps dropped) | ☐ | ☐ | ☐ |
| R-14 | Unfixed Debian CVEs | ☐ | ☐ | ☐ |
| R-15 | WAF rate rules not yet configured | n/a | ☐ at provisioning | ☐ |
| R-16 | No webhook surface or replay tests | ☐ | ☐ | ☐ |
| R-17 | Audit-log tamper evidence | ☐ | ☐ | ☐ |

**Load-test targets (decision):** ☐ approve the PROPOSED targets (50 users; reads p95 < 500 ms; writes p95 < 1 s; errors < 1 %) ☐ change to: ____________

**Penetration-test vendor (decision):** ____________ or ☐ not commissioning (reason: ____________)

Signed: ______________________ (project owner)    Date: ____________

Evidence reviewed: `README.md` in this folder (evidence index), at commit ____________.
