import { describe, expect, it } from "vitest";
import { payrollModel } from "@/lib/payroll-model";
import { peopleEvents } from "@/lib/people-events";
import type { State } from "@/lib/people-store";

const TODAY = "2026-10-29";
const base: State = {
  overrides: {},
  addedPeople: [],
  startedOnboarding: [],
  startedOffboarding: [],
  exitDates: {},
  exitDetails: {},
  cancelledExits: [],
  reactivated: [],
  notifications: [],
  preboardingLinks: {},
};
const details = (exitDate: string) => ({
  exitDate,
  type: "Renuncia" as const,
  reason: "Motivos personales",
  personalEmail: "x@y.com",
  rehireable: true,
});
const find = (s: State, name: string) => payrollModel(s, TODAY).all.find((p) => p.name === name)!;
const tabsOf = (s: State, name: string) => {
  const m = payrollModel(s, TODAY);
  return (["active", "upcoming", "leaving", "historical"] as const).filter((t) =>
    m[t].some((p) => p.name === name),
  );
};

describe("payrollModel lifecycle", () => {
  it("keeps a future exit active but listed as leaving", () => {
    const s: State = {
      ...base,
      overrides: { "E-1043": "en_offboarding" },
      exitDates: { "Lucas Pereira": "2026-11-10" },
      exitDetails: { "Lucas Pereira": details("2026-11-10") },
    };
    expect(find(s, "Lucas Pereira").lifecycle).toBe("En proceso de baja");
    expect(tabsOf(s, "Lucas Pereira")).toEqual(["active", "leaving", "historical"]);
  });

  it("moves a past exit out of the active payroll", () => {
    const s: State = {
      ...base,
      overrides: { "E-1045": "en_offboarding" },
      exitDates: { "Liam Carter": "2026-10-20" },
    };
    expect(find(s, "Liam Carter").lifecycle).toBe("Baja");
    expect(tabsOf(s, "Liam Carter")).not.toContain("active");
  });

  it("restores a cancelled exit to active with no exit date", () => {
    const s: State = {
      ...base,
      overrides: { "E-1042": "activo" },
      cancelledExits: ["Ana Martínez"],
    };
    const ana = find(s, "Ana Martínez");
    expect(ana.lifecycle).toBe("Activo");
    expect(ana.exitDate).toBe("");
  });

  it("reactivates a historical exit straight into payroll", () => {
    expect(find(base, "Marina Silva").lifecycle).toBe("Baja");
    const s: State = { ...base, overrides: { "X-902": "activo" }, reactivated: ["Marina Silva"] };
    expect(find(s, "Marina Silva").lifecycle).toBe("Activo");
    expect(tabsOf(s, "Marina Silva")).toContain("active");
  });

  it("leaves draft hires out of every list", () => {
    const draft = {
      ...find(base, "Ana Martínez"),
      id: "LG-0099",
      name: "Borrador Test",
      draft: true,
    } as unknown as State["addedPeople"][number];
    const s: State = { ...base, addedPeople: [draft] };
    expect(payrollModel(s, TODAY).all.some((p) => p.id === "LG-0099")).toBe(false);
  });
});

describe("peopleEvents", () => {
  it("adds the last day for exits and drops it once the exit is cancelled", () => {
    const leaving: State = {
      ...base,
      overrides: { "E-1043": "en_offboarding" },
      exitDates: { "Lucas Pereira": "2026-11-10" },
    };
    const lastDay = (s: State) =>
      peopleEvents(payrollModel(s, TODAY).all, 2026).some(
        (e) => e.type === "exit" && e.person === "Lucas Pereira",
      );
    expect(lastDay(leaving)).toBe(true);
    expect(
      lastDay({ ...base, overrides: { "E-1043": "activo" }, cancelledExits: ["Lucas Pereira"] }),
    ).toBe(false);
  });

  it("skips birthdays and anniversaries for people who already left", () => {
    const s: State = {
      ...base,
      overrides: { "E-1045": "en_offboarding" },
      exitDates: { "Liam Carter": "2026-10-20" },
    };
    const types = peopleEvents(payrollModel(s, TODAY).all, 2026)
      .filter((e) => e.person === "Liam Carter")
      .map((e) => e.type);
    expect(types).not.toContain("birthday");
    expect(types).not.toContain("anniversary");
  });
});

describe("demo leavers", () => {
  it("keeps people in the middle of an exit so Offboarding always has work", () => {
    const today = new Date().toLocaleDateString("sv-SE");
    const m = payrollModel(base, today);
    const leaving = m.all.filter((p) => p.lifecycle === "En proceso de baja");
    expect(leaving.length).toBeGreaterThanOrEqual(3);
    expect(leaving.every((p) => p.exitDate > today && p.reason)).toBe(true);
  });
});
