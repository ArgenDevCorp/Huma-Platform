import { describe, expect, it } from "vitest";
import { payrollModel } from "@/lib/payroll-model";
import type { State } from "@/lib/people-store";
import { DEFAULT_CATEGORIES } from "@/lib/survey-model";
import {
  DEMO_RUNS,
  MIN_GROUP,
  analyzeRun,
  generateResponses,
  runFromLaunched,
} from "@/lib/survey-results";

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
const people = payrollModel(base, "2026-10-30").all;
const run = (id: string) => DEMO_RUNS.find((r) => r.id === id)!;

describe("survey templates", () => {
  it("have the four survey types with real questions", () => {
    expect(DEFAULT_CATEGORIES.map((c) => c.id)).toEqual([
      "pulse",
      "clima",
      "capacitacion",
      "eventos",
    ]);
    for (const c of DEFAULT_CATEGORIES)
      for (const t of c.templates) {
        expect(t.questions.length).toBeGreaterThanOrEqual(4);
        // Toda pregunta cerrada tiene un tema para poder analizarla.
        for (const q of t.questions.filter((x) => x.type !== "texto"))
          expect(q.dimension).toBeTruthy();
      }
  });
});

describe("survey results", () => {
  it("are deterministic", () => {
    const a = generateResponses(run("r-clima-26"), people);
    const b = generateResponses(run("r-clima-26"), people);
    expect(a.responses).toEqual(b.responses);
  });

  it("only answer the questions of that survey", () => {
    const r = run("r-fin-25");
    const ids = new Set(r.questions.map((q) => q.id));
    for (const resp of generateResponses(r, people).responses) {
      for (const k of Object.keys(resp.answers)) expect(ids.has(k)).toBe(true);
    }
  });

  it("compute favorability from the actual answers", () => {
    const r = run("r-clima-26");
    const rep = analyzeRun(r, DEMO_RUNS, people);
    const q = rep.questions[0];
    const vals = rep.rawResponses
      .map((x) => x.answers[q.id])
      .filter((v): v is number => typeof v === "number");
    expect(q.fav).toBe(Math.round((vals.filter((v) => v >= 4).length / vals.length) * 100));
    expect(rep.responses).toBe(rep.rawResponses.length);
  });

  it("names the weakest dimension in the insights", () => {
    const rep = analyzeRun(run("r-induccion"), DEMO_RUNS, people);
    const worst = rep.dims[rep.dims.length - 1];
    expect(rep.insights.some((t) => t.includes(worst.name))).toBe(true);
  });

  it("hides areas with too few answers", () => {
    const rep = analyzeRun(run("r-clima-26"), DEMO_RUNS, people);
    for (const a of rep.areas) if (a.responses < MIN_GROUP) expect(a.fav).toBeNull();
  });

  it("compares with the previous edition", () => {
    const rep = analyzeRun(run("r-clima-26"), DEMO_RUNS, people);
    expect(rep.comparison?.name).toBe("Clima laboral 2025");
    expect(rep.trend.map((t) => t.name)).toEqual(["Clima laboral 2025", "Clima laboral 2026"]);
  });

  it("keeps the questions a launched survey was sent with", () => {
    const questions = [
      { id: "x-1", text: "Pregunta propia", type: "escala" as const, dimension: "General" },
    ];
    const r = runFromLaunched(
      {
        id: "L-1",
        name: "Mi encuesta",
        templateId: "clima-anual",
        categoryId: "clima",
        area: "Ventas",
        questions,
      },
      "2026-10-30",
    );
    expect(r.questions).toEqual(questions);
  });
});
