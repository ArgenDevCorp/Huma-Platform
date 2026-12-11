import { describe, expect, it } from "vitest";
import {
  buildPayrollModel,
  headcountChange,
  deriveLifecycle,
  inOffboardingList,
  inOnboardingList,
  isCancelledHire,
  onboardingNotStarted,
  resolveListTarget,
  toPayrollPerson,
} from "./model";
import { demoRoster } from "./test-fixtures";
import type { EmployeeStage, Lifecycle, RosterRow } from "./types";

const TODAY = "2026-12-04";
const row = (over: Partial<RosterRow>): RosterRow => ({ ...demoRoster()[0], ...over });

type LifecycleCase = [
  string,
  { exitDate?: string; hireDate?: string; stage: EmployeeStage },
  Lifecycle,
];
const lifecycleCases: LifecycleCase[] = [
  ["exit today is already Baja", { exitDate: TODAY, stage: "offboarding" }, "exited"],
  ["exit tomorrow is leaving", { exitDate: "2026-12-05", stage: "offboarding" }, "leaving"],
  ["past exit not completed is Baja", { exitDate: "2026-11-01", stage: "offboarding" }, "exited"],
  ["hire today is active", { hireDate: TODAY, stage: "upcoming_hire" }, "active"],
  ["hire tomorrow is upcoming", { hireDate: "2026-12-05", stage: "upcoming_hire" }, "upcoming"],
  ["hire tomorrow onboarding", { hireDate: "2026-12-05", stage: "onboarding" }, "upcoming"],
  ["hire tomorrow, stage active", { hireDate: "2026-12-05", stage: "active" }, "active"],
  // PL-04: a cancelled hire (exit date = the future hire date) is closed at once.
  [
    "cancelled future hire is Baja",
    { hireDate: "2026-12-20", exitDate: "2026-12-20", stage: "exited" },
    "exited",
  ],
];

describe("deriveLifecycle (rule 1.6)", () => {
  it.each(lifecycleCases)("%s", (_label, over, expected) => {
    expect(deriveLifecycle({ hireDate: "2026-01-01", exitDate: null, ...over }, TODAY)).toBe(
      expected,
    );
  });
});

describe("toPayrollPerson", () => {
  it("fills the legacy PayrollPerson fields", () => {
    const p = toPayrollPerson(
      row({
        id: "uuid-1",
        fileNumber: 7,
        position: null,
        country: null,
        city: "",
        managerName: null,
        workEmail: null,
        birthDate: null,
        modality: "hybrid",
        gender: "prefer_not_to_say",
        exitType: "termination",
        exitDate: "2026-11-01",
        exitReason: "Reestructuración",
        stage: "exited",
      }),
      TODAY,
    );
    expect(p).toMatchObject({
      id: "uuid-1",
      fileNumber: "LG-0007",
      role: "—",
      country: "—",
      office: "—",
      lead: "—",
      email: "",
      birthday: "",
      modality: "Híbrido",
      gender: undefined,
      exitType: "Desvinculación",
      reason: "Reestructuración",
      lifecycle: "Baja",
      status: "Baja",
    });
  });

  it("marks onboarding people", () => {
    expect(toPayrollPerson(row({ stage: "onboarding" }), TODAY).status).toBe("Onboarding");
  });
});

describe("buildPayrollModel leads", () => {
  it("resolves leads by unique name; missing leads show —", () => {
    const m = buildPayrollModel(demoRoster(TODAY), TODAY);
    const byId = new Map(m.all.map((p) => [p.id, p]));
    // "Florencia Méndez" is not on the roster.
    expect(byId.get("C-03")!.lead).toBe("—");
    const names = new Set(m.all.map((p) => p.name));
    for (const p of m.all) if (p.lead !== "—") expect(names.has(p.lead), p.id).toBe(true);
  });
});

describe("module lists (profile 'Abrir' and ?person=)", () => {
  const person = (over: Partial<RosterRow>) => toPayrollPerson(row(over), TODAY);
  it("lists onboarding and upcoming hires in Onboarding, not active employees", () => {
    expect(inOnboardingList(person({ stage: "onboarding", hireDate: "2026-11-20" }))).toBe(true);
    expect(inOnboardingList(person({ stage: "upcoming_hire", hireDate: "2026-12-20" }))).toBe(true);
    expect(
      inOnboardingList(person({ stage: "active", hireDate: "2025-01-01", exitDate: null })),
    ).toBe(false);
  });
  it("PL-02: keeps an upcoming hire whose date passed, flagged as not started", () => {
    const late = person({ stage: "upcoming_hire", hireDate: "2026-11-20", exitDate: null });
    expect(late.lifecycle).toBe("Activo");
    expect(inOnboardingList(late)).toBe(true);
    expect(onboardingNotStarted(late, TODAY)).toBe(true);
    expect(
      onboardingNotStarted(person({ stage: "upcoming_hire", hireDate: "2026-12-20" }), TODAY),
    ).toBe(false);
    expect(
      onboardingNotStarted(person({ stage: "onboarding", hireDate: "2026-11-20" }), TODAY),
    ).toBe(false);
  });
  it("PL-04: a cancelled hire is in no module list and in no count", () => {
    const cancelled = row({
      id: "cancelled",
      stage: "exited",
      hireDate: "2026-12-20",
      exitDate: "2026-12-20",
      exitType: "hire_cancelled",
      exitReason: "Rechazó la oferta",
      hireCancelled: true,
    });
    const p = toPayrollPerson(cancelled, TODAY);
    expect(isCancelledHire(p)).toBe(true);
    expect(inOnboardingList(p)).toBe(false);
    expect(inOffboardingList(p)).toBe(false);
    const base = buildPayrollModel(demoRoster(TODAY), TODAY);
    const withIt = buildPayrollModel([...demoRoster(TODAY), cancelled], TODAY);
    expect(withIt.counts).toEqual(base.counts);
    expect(withIt.active.some((x) => x.id === "cancelled")).toBe(false);
    expect(withIt.upcoming.some((x) => x.id === "cancelled")).toBe(false);
  });
  it("PL-04: the same for a viewer without exit details (redacted row, flag kept)", () => {
    const redacted = row({
      id: "cancelled",
      stage: "exited",
      hireDate: "2026-11-20",
      exitDate: "2026-11-20",
      exitType: null,
      exitReason: null,
      exitStatus: null,
      hireCancelled: true,
    });
    const p = toPayrollPerson(redacted, TODAY);
    expect(isCancelledHire(p)).toBe(true);
    expect(p.exitType).toBe("Ingreso cancelado");
    const base = buildPayrollModel(demoRoster(TODAY), TODAY);
    const withIt = buildPayrollModel([...demoRoster(TODAY), redacted], TODAY);
    expect(withIt.counts).toEqual(base.counts);
  });
  it("a real exit is never a cancelled hire, whatever its exit type", () => {
    const p = toPayrollPerson(
      row({ stage: "exited", exitDate: "2026-11-01", exitType: null, hireCancelled: false }),
      TODAY,
    );
    expect(isCancelledHire(p)).toBe(false);
  });
  it("lists people leaving in Offboarding, not active ones or completed exits", () => {
    expect(inOffboardingList(person({ stage: "offboarding", exitDate: "2026-12-20" }))).toBe(true);
    expect(inOffboardingList(person({ stage: "active", exitDate: "2026-12-20" }))).toBe(true);
    expect(inOffboardingList(person({ stage: "active", exitDate: null }))).toBe(false);
    expect(inOffboardingList(person({ stage: "exited", exitDate: "2026-11-01" }))).toBe(false);
  });
});

describe("resolveListTarget", () => {
  const list = [
    { id: "a", name: "Ana" },
    { id: "b", name: "Bruno" },
  ];
  it("shows the first person when there is no pick and no link", () => {
    expect(resolveListTarget(list, "", undefined)).toEqual({ current: list[0], missing: false });
  });
  it("selects the linked person, by id or by name (old links)", () => {
    expect(resolveListTarget(list, "", "b")).toEqual({ current: list[1], missing: false });
    expect(resolveListTarget(list, "", "Bruno")).toEqual({ current: list[1], missing: false });
  });
  it("selects nobody when the linked person is not in the list", () => {
    expect(resolveListTarget(list, "", "z")).toEqual({ current: undefined, missing: true });
    expect(resolveListTarget([], "", "z")).toEqual({ current: undefined, missing: true });
  });
  it("lets a pick from the selector win over the link", () => {
    expect(resolveListTarget(list, "a", "z")).toEqual({ current: list[0], missing: false });
    expect(resolveListTarget(list, "b", "a")).toEqual({ current: list[1], missing: false });
  });
  it("falls back to the first person when the pick left the list", () => {
    expect(resolveListTarget(list, "gone", undefined)).toEqual({
      current: list[0],
      missing: false,
    });
  });
  it("handles an empty list", () => {
    expect(resolveListTarget([], "", undefined)).toEqual({ current: undefined, missing: false });
  });
});

describe("headcountChange (both comparisons, owner decision)", () => {
  const people = (rows: Partial<RosterRow>[], today: string) =>
    rows.map((r, i) => toPayrollPerson(row({ id: `p${i}`, exitDate: null, ...r }), today));

  it("compares with a month and a year ago, same rule on both sides", () => {
    const today = "2026-12-04";
    const all = people(
      [
        { hireDate: "2024-01-10", stage: "active" },
        { hireDate: "2026-01-05", stage: "active" },
        { hireDate: "2026-11-20", stage: "active" },
        { hireDate: "2024-02-01", stage: "exited", exitDate: "2026-11-15" },
      ],
      today,
    );
    // Now: 3. A month ago (Nov 4): 3 (the exit still there, the Nov 20 hire not yet).
    // A year ago (Dec 4, 2025): 2 (the 2024 hire and the later exit).
    expect(headcountChange(all, today, 3)).toEqual({ month: 0, year: 1 });
  });

  it("is null for the year when nobody had joined a year ago", () => {
    const today = "2026-12-04";
    const all = people([{ hireDate: "2026-03-01", stage: "active" }], today);
    expect(headcountChange(all, today, 1)).toEqual({ month: 0, year: null });
  });

  it("ignores upcoming hires and cancelled hires for the year data check", () => {
    const today = "2026-12-04";
    const all = people(
      [
        { hireDate: "2026-03-01", stage: "active" },
        { hireDate: "2025-01-01", stage: "exited", exitDate: "2025-01-01", hireCancelled: true },
      ],
      today,
    );
    expect(headcountChange(all, today, 1).year).toBeNull();
  });

  it("clamps the day at month ends instead of overflowing", () => {
    // Mar 31 → Feb 28 (not Mar 3): someone hired on Mar 1 was not there a month ago.
    const all = people([{ hireDate: "2027-03-01", stage: "active" }], "2027-03-31");
    expect(headcountChange(all, "2027-03-31", 1).month).toBe(1);
  });

  it("exposes both deltas in the model counts", () => {
    const model = buildPayrollModel(demoRoster(TODAY), TODAY);
    expect(model.counts).toHaveProperty("delta");
    expect(model.counts).toHaveProperty("deltaYear");
  });
});
