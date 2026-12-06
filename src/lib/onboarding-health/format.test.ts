import { describe, expect, it } from "vitest";
import { formatDays, formatPct, healthCsv } from "./format";
import type { OnboardingHealth } from "./types";

const labels = {
  name: "Nombre",
  department: "Área",
  hireDate: "Ingreso",
  day: "Día",
  overdue: "Vencidas",
  buddy: "Buddy",
  pulses: "Check-ins",
};

describe("onboarding health format", () => {
  it("formats nulls", () => {
    expect(formatPct(null)).toBe("—");
    expect(formatPct(66.6)).toBe("67%");
    expect(formatDays(12.345)).toBe("12.3");
  });

  it("neutralizes CSV cells and never includes the signal", () => {
    const h = {
      people: [
        {
          employeeId: "e",
          name: "=HYPERLINK(1)",
          departmentName: null,
          hireDate: "2027-01-01",
          stage: "onboarding",
          day: 3,
          overdueCount: 0,
          buddyName: null,
          buddyOnTime: null,
          pulses: [],
          risk: { level: "at_risk", reasons: ["help_requested"], since: null },
        },
      ],
    } as unknown as OnboardingHealth;
    const csv = healthCsv(h, labels);
    expect(csv).not.toContain('"=HYPERLINK');
    expect(csv).not.toContain("at_risk");
    expect(csv).not.toContain("help_requested");
  });
});
