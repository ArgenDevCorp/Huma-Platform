import { describe, expect, it } from "vitest";
import { buildPayrollModel } from "@/lib/people/model";
import { demoRoster, type DemoOverride } from "@/lib/people/test-fixtures";
import { peopleEvents } from "@/lib/people-events";

const TODAY = "2026-10-29";
type Overrides = Partial<Record<string, DemoOverride>>;
const modelOf = (o: Overrides = {}) => buildPayrollModel(demoRoster(TODAY, o), TODAY);
const find = (o: Overrides, name: string) => modelOf(o).all.find((p) => p.name === name)!;
const tabsOf = (o: Overrides, name: string) => {
  const m = modelOf(o);
  return (["active", "upcoming", "leaving", "historical"] as const).filter((t) =>
    m[t].some((p) => p.name === name),
  );
};
const leaving = (exitDate: string): DemoOverride => ({
  stage: "offboarding",
  exitDate,
  exit: { exitType: "resignation", reason: "Motivos personales", status: "in_progress" },
});
const restored: DemoOverride = { stage: "active", exitDate: null, exit: null };

describe("payroll model lifecycle", () => {
  it("keeps a future exit active but listed as leaving", () => {
    const o = { "E-1043": leaving("2026-11-10") };
    expect(find(o, "Lucas Pereira").lifecycle).toBe("En proceso de baja");
    expect(find(o, "Lucas Pereira").exitType).toBe("Renuncia");
    expect(tabsOf(o, "Lucas Pereira")).toEqual(["active", "leaving", "historical"]);
  });

  it("moves a past exit out of the active payroll", () => {
    const o = { "E-1045": leaving("2026-10-20") };
    expect(find(o, "Liam Carter").lifecycle).toBe("Baja");
    expect(tabsOf(o, "Liam Carter")).not.toContain("active");
  });

  it("restores a cancelled exit to active with no exit date", () => {
    const ana = find({ "E-1042": restored }, "Ana Martínez");
    expect(ana.lifecycle).toBe("Activo");
    expect(ana.exitDate).toBe("");
    expect(ana.exitType).toBe("—");
  });

  it("reactivates a historical exit straight into payroll", () => {
    expect(find({}, "Marina Silva").lifecycle).toBe("Baja");
    const o = { "X-902": restored };
    expect(find(o, "Marina Silva").lifecycle).toBe("Activo");
    expect(tabsOf(o, "Marina Silva")).toContain("active");
  });
});

describe("peopleEvents", () => {
  it("adds the last day for exits and drops it once the exit is cancelled", () => {
    const lastDay = (o: Overrides) =>
      peopleEvents(modelOf(o).all, 2026).some(
        (e) => e.type === "exit" && e.person === "Lucas Pereira",
      );
    expect(lastDay({ "E-1043": leaving("2026-11-10") })).toBe(true);
    expect(lastDay({ "E-1043": restored })).toBe(false);
  });

  it("PL-04: a cancelled hire has no hire nor exit event", () => {
    const events = peopleEvents(
      modelOf({
        "E-1043": {
          stage: "exited",
          hireDate: "2026-11-10",
          exitDate: "2026-11-10",
          exit: { exitType: "hire_cancelled", reason: "Rechazó la oferta", status: "completed" },
          hireCancelled: true,
        },
      }).all,
      2026,
    ).filter((e) => e.person === "Lucas Pereira");
    expect(events).toEqual([]);
  });

  it("PL-04: also for a viewer without exit details (exit type redacted, flag kept)", () => {
    const events = peopleEvents(
      modelOf({
        "E-1043": {
          stage: "exited",
          hireDate: "2026-11-10",
          exitDate: "2026-11-10",
          exit: undefined,
          hireCancelled: true,
        },
      }).all,
      2026,
    ).filter((e) => e.person === "Lucas Pereira");
    expect(events).toEqual([]);
  });

  it("skips birthdays and anniversaries for people who already left", () => {
    const types = peopleEvents(modelOf({ "E-1045": leaving("2026-10-20") }).all, 2026)
      .filter((e) => e.person === "Liam Carter")
      .map((e) => e.type);
    expect(types).not.toContain("birthday");
    expect(types).not.toContain("anniversary");
  });
});

describe("demo leavers", () => {
  it("keeps people in the middle of an exit so Offboarding always has work", () => {
    // Relative demo dates come from the real clock.
    const today = new Date().toLocaleDateString("sv-SE");
    const m = buildPayrollModel(demoRoster(today), today);
    const inProgress = m.all.filter((p) => p.lifecycle === "En proceso de baja");
    expect(inProgress.length).toBeGreaterThanOrEqual(3);
    expect(inProgress.every((p) => p.exitDate > today && p.reason)).toBe(true);
  });
});
