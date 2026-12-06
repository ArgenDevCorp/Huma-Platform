import { describe, expect, it } from "vitest";
import { surveyQuestions } from "../src/lib/surveys/schemas";
import { buildPulseRows, type PulseDemoHire } from "./pulse-demo";

const hires: PulseDemoHire[] = Array.from({ length: 10 }, (_, i) => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
  hireDate: `2027-01-${String(2 + i).padStart(2, "0")}`,
  managerId: null,
  firstName: `Persona ${i}`,
  hasBuddy: i % 2 === 0,
  buddyId: i % 2 === 0 ? "00000000-0000-4000-8000-999999999999" : null,
}));

describe("pulse demo rows", () => {
  const rows = buildPulseRows(hires, "2027-02-20", "es");

  it("covers 8+ hires with valid frozen copies and answers for every required question", () => {
    expect(new Set(rows.map((r) => r.employeeId)).size).toBeGreaterThanOrEqual(8);
    for (const r of rows) {
      expect(surveyQuestions.safeParse(r.questions).success).toBe(true);
      for (const q of r.questions) if (q.required) expect(r.answers[q.id]).toBeDefined();
      expect(r.submittedAt < "2027-02-20").toBe(true);
    }
  });

  it("includes at_risk-like answers (help requested) and calm ones", () => {
    expect(rows.some((r) => r.answers.nh_help === true)).toBe(true);
    expect(rows.some((r) => r.answers.nh_help === false)).toBe(true);
  });

  it("never seeds a pulse that is not due yet", () => {
    expect(buildPulseRows(hires, "2027-01-05", "es")).toEqual([]);
  });
});
