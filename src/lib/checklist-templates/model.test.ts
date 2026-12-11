import { describe, expect, it } from "vitest";
import { DEFAULT_TEMPLATES } from "./defaults";
import {
  defaultTemplate,
  effectiveTemplate,
  materializeTemplate,
  moveItem,
  nextPhaseId,
  nextStepId,
  templateError,
  type ChecklistTemplate,
} from "./model";
import { checklistFor, offboardingChecklistFor } from "@/lib/onboarding-checklist";

const one = (over: Partial<ChecklistTemplate["phases"][number]["steps"][number]> = {}) =>
  ({
    phases: [
      {
        id: "p1",
        title: "Fase",
        subtitle: "",
        steps: [{ id: 5000, title: "Paso", owner: "RRHH", offsetDays: 2, ...over }],
      },
    ],
  }) as ChecklistTemplate;

describe("default templates", () => {
  it("are valid in both languages, with the same step ids and offsets", () => {
    for (const kind of ["onboarding", "offboarding"] as const) {
      const es = DEFAULT_TEMPLATES[kind].es;
      const en = DEFAULT_TEMPLATES[kind].en;
      expect(templateError(kind, es)).toBeNull();
      expect(templateError(kind, en)).toBeNull();
      const shape = (t: ChecklistTemplate) =>
        t.phases.map((p) => [p.id, p.steps.map((s) => [s.id, s.offsetDays, !!s.automation])]);
      expect(shape(en)).toEqual(shape(es));
    }
  });

  it("picks the organization language (Spanish when unknown) and returns a copy", () => {
    expect(defaultTemplate("onboarding", "en").phases[0].title).toBe("Phase 1 · Pre-boarding");
    expect(defaultTemplate("onboarding", "fr").phases[0].title).toBe("Fase 1 · Pre-boarding");
    const copy = defaultTemplate("onboarding", "es");
    copy.phases[0].title = "x";
    expect(DEFAULT_TEMPLATES.onboarding.es.phases[0].title).toBe("Fase 1 · Pre-boarding");
  });
});

describe("checklistFor with templates", () => {
  it("keeps the previous default checklist (ids, owners, dates) without a company template", () => {
    const steps = checklistFor("2026-11-02").flatMap((p) => p.steps);
    expect(steps.map((s) => s.id)).toEqual([101, 102, 103, 104, 201, 202, 203, 301, 302, 401, 402]);
    expect(steps[0]).toEqual({
      id: 101,
      title: "Registrar ingreso y solicitar documentación",
      owner: "RRHH",
      area: "RRHH",
      due: "2026-10-30",
      done: false,
      automation: "Recordatorio automático",
    });
    expect(steps.find((s) => s.id === 402)?.due).toBe("2027-01-01");
  });

  it("uses a valid company template and ignores an invalid one", () => {
    const company = one({ assignee: "buddy", automation: "Mail" });
    const phases = checklistFor("2026-11-02", company, "es");
    expect(phases).toHaveLength(1);
    expect(phases[0].steps[0]).toMatchObject({
      id: 5000,
      due: "2026-11-04",
      assignee: "buddy",
      automation: "Mail",
    });
    const broken = { phases: [] };
    expect(checklistFor("2026-11-02", broken, "en")[0].title).toBe("Phase 1 · Pre-boarding");
  });

  it("dates offboarding steps from the exit date", () => {
    const steps = offboardingChecklistFor("2026-11-20", null, "en").flatMap((p) => p.steps);
    expect(steps.find((s) => s.id === 501)).toMatchObject({
      due: "2026-11-06",
      title: "Record the exit date and reason",
    });
    expect(steps.find((s) => s.id === 523)?.due).toBe("2026-11-23");
  });

  it("materializes copies that do not share state", () => {
    const a = materializeTemplate(defaultTemplate("onboarding", "es"), "2026-11-02");
    const b = materializeTemplate(defaultTemplate("onboarding", "es"), "2026-11-02");
    a[0].steps[0].done = true;
    expect(b[0].steps[0].done).toBe(false);
  });
});

describe("templateError (same limits as the database)", () => {
  it("accepts a minimal template", () => {
    expect(templateError("onboarding", one())).toBeNull();
    expect(effectiveTemplate("onboarding", one(), "en").phases[0].id).toBe("p1");
  });

  it("rejects each broken field", () => {
    expect(templateError("onboarding", null)).toBe("noPhases");
    expect(templateError("onboarding", { phases: [] })).toBe("noPhases");
    expect(templateError("onboarding", one({ title: "  " }))).toBe("stepTitle");
    expect(templateError("onboarding", one({ offsetDays: 1.5 }))).toBe("stepOffset");
    expect(templateError("onboarding", one({ offsetDays: 731 }))).toBe("stepOffset");
    expect(templateError("onboarding", one({ offsetDays: -366 }))).toBe("stepOffset");
    expect(templateError("onboarding", one({ owner: "x".repeat(121) }))).toBe("stepOwner");
    // Every step needs an owner, like a checklist task's area (validTask).
    expect(templateError("onboarding", one({ owner: "" }))).toBe("stepOwner");
    expect(templateError("onboarding", one({ owner: "   " }))).toBe("stepOwner");
    expect(templateError("onboarding", one({ id: 0 }))).toBe("stepId");
    expect(templateError("onboarding", one({ automation: "x".repeat(81) }))).toBe("automation");
    expect(templateError("onboarding", one({ assignee: "leader" as unknown as "buddy" }))).toBe(
      "assignee",
    );
    // The buddy only exists during onboarding.
    expect(templateError("offboarding", one({ assignee: "buddy" }))).toBe("assignee");
    const dupSteps = one();
    dupSteps.phases[0].steps.push({ ...dupSteps.phases[0].steps[0] });
    expect(templateError("onboarding", dupSteps)).toBe("stepId");
    const dupPhases = one();
    dupPhases.phases.push({ ...dupPhases.phases[0], steps: [] });
    expect(templateError("onboarding", dupPhases)).toBe("phaseId");
    const badPhase = one();
    badPhase.phases[0].title = "";
    expect(templateError("onboarding", badPhase)).toBe("phaseTitle");
    const many = {
      phases: Array.from({ length: 21 }, (_, i) => ({
        ...one().phases[0],
        id: `p${i}`,
        steps: [],
      })),
    };
    expect(templateError("onboarding", many)).toBe("tooManyPhases");
  });
});

describe("editor helpers", () => {
  it("creates ids that are not in use", () => {
    const t = defaultTemplate("onboarding", "es");
    expect(nextStepId(t)).toBe(1001);
    t.phases[0].steps.push({ id: 1700000000000, title: "x", owner: "", offsetDays: 0 });
    expect(nextStepId(t)).toBe(1700000000001);
    expect(nextPhaseId(t)).toBe("phase-5");
    t.phases.push({ id: "phase-5", title: "x", subtitle: "", steps: [] });
    expect(nextPhaseId(t)).toBe("phase-6");
  });

  it("moves items within bounds", () => {
    expect(moveItem([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moveItem([1, 2, 3], 2, -1)).toEqual([1, 3, 2]);
    expect(moveItem([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(moveItem([1, 2, 3], 2, 1)).toEqual([1, 2, 3]);
  });
});
