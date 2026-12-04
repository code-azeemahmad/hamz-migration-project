import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { STATUS_TONES, statusTone } from "@/lib/utilities/status-tone";

// Every status the tone map names must be a value the backend can actually send: an enum
// value in models/enums.py or an audit outcome string recorded by the services.
const backend = path.resolve(__dirname, "../../backend/app");
const enums = readFileSync(path.join(backend, "models/enums.py"), "utf8");
const ENUM_VALUES = new Set([...enums.matchAll(/^\s+[A-Z_]+ = "([A-Z_]+)"/gm)].map((m) => m[1]));
const AUDIT_OUTCOMES = new Set(["SUCCESS", "ALLOW", "DENY", "DENIED", "ERROR", "PENDING_SCAN", "REJECTED"]);

describe("statusTone", () => {
  it("only maps statuses the backend knows", () => {
    expect(ENUM_VALUES.size).toBeGreaterThan(20);
    const unknown = Object.keys(STATUS_TONES).filter((s) => !ENUM_VALUES.has(s) && !AUDIT_OUTCOMES.has(s));
    expect(unknown).toEqual([]);
  });

  it("separates statuses that need action from finished and failed ones", () => {
    expect(statusTone("RECEIVED")).toBe("warning");
    expect(statusTone("ACCEPTED")).toBe("success");
    expect(statusTone("INFECTED")).toBe("danger");
    expect(statusTone("SOMETHING_NEW")).toBe("neutral");
    expect(statusTone(null)).toBe("neutral");
  });
});
