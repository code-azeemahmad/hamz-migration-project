import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CASE_STAGES, caseStatusInfo } from "@/lib/utilities/case-status";

// The backend's CaseClientStatus enum is the source of truth for client-visible statuses.
const enums = readFileSync(path.resolve(__dirname, "../../backend/app/models/enums.py"), "utf8");
const block = /class CaseClientStatus\(enum\.StrEnum\):([\s\S]*?)\n\n/.exec(enums)?.[1] ?? "";
const BACKEND_STATUSES = [...block.matchAll(/^\s+([A-Z_]+) = "/gm)].map((m) => m[1]);

describe("caseStatusInfo", () => {
  it("explains every client-visible status the backend can send", () => {
    expect(BACKEND_STATUSES.length).toBeGreaterThan(0);
    for (const status of BACKEND_STATUSES) {
      const info = caseStatusInfo(status);
      expect(info.label, status).not.toMatch(/_/);
      expect(info.summary.length, status).toBeGreaterThan(10);
      expect(info.next.length, status).toBeGreaterThan(10);
      expect(info.stage).toBeGreaterThanOrEqual(0);
      expect(info.stage).toBeLessThan(CASE_STAGES.length);
    }
  });

  it("flags only ACTION_REQUIRED as needing the applicant", () => {
    expect(BACKEND_STATUSES.filter((s) => caseStatusInfo(s).needsAction)).toEqual(["ACTION_REQUIRED"]);
  });

  it("reads unknown statuses neutrally instead of failing", () => {
    expect(caseStatusInfo("ON_HOLD")).toMatchObject({ label: "On hold", needsAction: false, stage: 0 });
  });
});
