// PROPOSED Phase 7 load targets (HM-037). Owner decision pending: these are recorded as
// PROPOSED in project-management/decisions.md until the owner approves or adjusts them.
//
//   50 concurrent virtual users for 10 minutes (soak)
//   reads  p95 < 500 ms
//   writes p95 < 1000 ms
//   errors < 1 %
export const THRESHOLDS = {
  "http_req_duration{kind:read}": ["p(95)<500"],
  "http_req_duration{kind:write}": ["p(95)<1000"],
  http_req_failed: ["rate<0.01"],
  checks: ["rate>0.99"],
};
