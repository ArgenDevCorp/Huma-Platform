import { describe, expect, it } from "vitest";
import { toHealth, toParticipation } from "./service";

const person = {
  employeeId: "e1",
  name: "Ana",
  hireDate: "2027-01-04",
  stage: "onboarding",
  day: 7,
  overdueCount: 1,
  pulses: [
    { audience: "new_hire", offsetDays: 7, status: "responded", invitationId: "i1" },
    { audience: "x", offsetDays: 7, status: "sent" },
  ],
  risk: { level: "at_risk", reasons: ["help_requested", "nope"], since: "2027-01-10" },
};

describe("onboarding health mapper", () => {
  it("maps the signal only with canSeeSignal", () => {
    const h = toHealth({
      canSeeSignal: true,
      kpis: { attention: { watch: 1, atRisk: 2 } },
      autonomy: { by30: 1, by90: 0, notBy90: 0, noData: 3 },
      people: [person],
    });
    expect(h.kpis.attention).toEqual({ watch: 1, atRisk: 2 });
    expect(h.people[0].risk).toEqual({
      level: "at_risk",
      reasons: ["help_requested"],
      since: "2027-01-10",
    });
    expect(h.people[0].pulses).toHaveLength(1);
  });

  it("drops the signal, reasons and autonomy without canSeeSignal even if sent", () => {
    const h = toHealth({
      canSeeSignal: false,
      kpis: { attention: { watch: 1, atRisk: 2 }, earlyExits: { count: 1, flaggedBefore: 1 } },
      autonomy: { by30: 1 },
      people: [person],
    });
    expect(h.kpis.attention).toBeNull();
    expect(h.kpis.earlyExits.flaggedBefore).toBeNull();
    expect(h.autonomy).toBeNull();
    expect(h.people[0].risk).toBeNull();
  });

  it("maps participation and null", () => {
    expect(toParticipation(null)).toBeNull();
    expect(toParticipation({ invited: 6, responded: 3, groups: [] })).toEqual({
      invited: 6,
      responded: 3,
      groups: [],
    });
  });
});
