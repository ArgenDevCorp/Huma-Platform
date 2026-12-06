import { describe, expect, it } from "vitest";
import { isAbsenceRequestContext, mergeAbsenceRequestVars } from "./absence-request-render";

describe("absence request render vars", () => {
  it("recognizes the five kinds only", () => {
    expect(isAbsenceRequestContext({ kind: "absence_notice" })).toBe(true);
    expect(isAbsenceRequestContext({ kind: "invitation" })).toBe(false);
  });

  it("drops the type of a notice and bad dates", () => {
    const out = mergeAbsenceRequestVars(
      { kind: "absence_notice", params: { requestId: "x" } },
      { kind: "notice", typeName: "Enfermedad", startOn: "2027-03-01", endOn: "nope" },
    );
    const p = out.params as Record<string, unknown>;
    expect(p.typeName).toBe("");
    expect(p.startOn).toBe("2027-03-01");
    expect(p.endOn).toBe("");
    expect(p.requestId).toBe("x");
  });
});
