import { describe, expect, it } from "vitest";
import { analyzeAggregated, climateFromAggregated, MIN_GROUP, type Translate } from "./analysis";
import type { AggregatedQuestion, AggregatedResults, SurveyQuestion } from "./types";

// Translator that makes the rules visible in assertions: key + vars as JSON.
const t: Translate = (key, vars) => (vars ? `${key} ${JSON.stringify(vars)}` : key);

const QUESTIONS: SurveyQuestion[] = [
  { id: "q-lead-1", type: "scale", text: "Mi líder comunica.", dimension: "leadership" },
  { id: "q-lead-2", type: "scale", text: "Confío en la dirección.", dimension: "leadership" },
  { id: "q-rec-1", type: "scale", text: "Me reconocen.", dimension: "recognition" },
  { id: "q-comp-1", type: "scale", text: "Mi sueldo es justo.", dimension: "compensation" },
  { id: "q-enps", type: "nps", text: "¿Recomendarías?", dimension: "enps" },
  { id: "q-again", type: "yes_no", text: "¿Volverías?" },
  { id: "q-txt", type: "text", text: "¿Qué cambiarías?", tone: "negative" },
];

type Raw = { area: string; answers: Record<string, number | boolean | string> };

/** Seeded generator (mulberry32), same idea as the old browser demo data. */
function generate(n: number, seed: number, areas: string[], shift: Record<string, number> = {}) {
  let a = seed >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const out: Raw[] = [];
  for (let i = 0; i < n; i += 1) {
    const area = areas[i % areas.length];
    const answers: Raw["answers"] = {};
    for (const q of QUESTIONS) {
      const bias = (q.dimension && shift[q.dimension]) || 0;
      if (q.type === "scale")
        answers[q.id] = Math.min(5, Math.max(1, Math.round(1 + rand() * 4 + bias)));
      if (q.type === "nps") answers[q.id] = Math.min(10, Math.round(rand() * 10 + bias));
      if (q.type === "yes_no") answers[q.id] = rand() > 0.3;
      if (q.type === "text" && rand() > 0.4) answers[q.id] = `comentario ${i}`;
    }
    out.push({ area, answers });
  }
  return out;
}

const dist = (values: (number | boolean | string)[]) => {
  const d: Record<string, number> = {};
  for (const v of values) d[String(v)] = (d[String(v)] ?? 0) + 1;
  return d;
};

/** What `survey_results` returns, with only the primary suppression (enough for the port). */
function aggregate(
  raw: Raw[],
  cut: "none" | "department",
): Extract<AggregatedResults, { status: "ok" }> {
  const areas = Array.from(new Set(raw.map((r) => r.area))).sort();
  let hidden = 0;
  const questions: AggregatedQuestion[] = QUESTIONS.map((q) => {
    const answered = raw.filter((r) => q.id in r.answers);
    if (answered.length < MIN_GROUP) return { id: q.id, suppressed: true };
    if (q.type === "text") {
      return {
        id: q.id,
        type: "text",
        suppressed: false,
        comments: answered.map((r) => String(r.answers[q.id])),
      };
    }
    const groups =
      cut === "none"
        ? undefined
        : areas.map((area) => {
            const rs = answered.filter((r) => r.area === area);
            return rs.length < MIN_GROUP
              ? ({ key: null, suppressed: true } as const)
              : { key: area, n: rs.length, dist: dist(rs.map((r) => r.answers[q.id])) };
          });
    hidden = groups ? groups.filter((g) => g.suppressed).length : 0;
    return {
      id: q.id,
      type: q.type,
      dimension: q.dimension,
      total: { n: answered.length, dist: dist(answered.map((r) => r.answers[q.id])) },
      groups,
    };
  });
  return { status: "ok", minGroup: MIN_GROUP, n: raw.length, cut, hiddenGroups: hidden, questions };
}

// Reference: the old per-person formulas of `analyzeSurvey` (favorability 4–5 / 1–2).
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
function refFav(values: number[]) {
  return {
    fav: pct(values.filter((v) => v >= 4).length, values.length),
    unf: pct(values.filter((v) => v <= 2).length, values.length),
    mean: values.length
      ? Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 10) / 10
      : 0,
  };
}
const scaleValues = (raw: Raw[], ids: string[]) =>
  raw.flatMap((r) =>
    ids.map((id) => r.answers[id]).filter((v): v is number => typeof v === "number"),
  );

const AREAS = ["Comercial", "Operaciones", "Tecnología", "RRHH"];
const raw = generate(37, 2026, AREAS, { compensation: -1.2, leadership: 0.6 });
const input = (cut: "none" | "department", extra = {}) => ({
  results: aggregate(raw, cut),
  questions: QUESTIONS,
  categoryKey: "climate",
  groupLabels: Object.fromEntries(AREAS.map((a) => [a, a])),
  ...extra,
});

describe("analyzeAggregated (port of the per-person analysis)", () => {
  it("computes favorability per question, dimension and overall like the raw answers", () => {
    const rep = analyzeAggregated(input("none"), t);
    for (const q of rep.questions) {
      const vals = scaleValues(raw, [q.id]);
      expect({ fav: q.fav, unf: q.unf, mean: q.mean }).toEqual(refFav(vals));
      expect(q.dist.reduce((s, c) => s + c, 0)).toBe(vals.length);
    }
    const scaleIds = QUESTIONS.filter((q) => q.type === "scale").map((q) => q.id);
    expect(rep.overall.fav).toBe(refFav(scaleValues(raw, scaleIds)).fav);
    const lead = rep.dims.find((d) => d.key === "leadership")!;
    expect(lead.fav).toBe(refFav(scaleValues(raw, ["q-lead-1", "q-lead-2"])).fav);
    expect(rep.dims.map((d) => d.fav)).toEqual(
      [...rep.dims.map((d) => d.fav)].sort((a, b) => b - a),
    );
  });

  it("computes eNPS as %9–10 minus %0–6", () => {
    const rep = analyzeAggregated(input("none"), t);
    const vals = raw.map((r) => r.answers["q-enps"] as number);
    const expected =
      pct(vals.filter((v) => v >= 9).length, vals.length) -
      pct(vals.filter((v) => v <= 6).length, vals.length);
    expect(rep.nps[0]).toMatchObject({ label: "eNPS", score: expected, n: vals.length });
    expect(rep.kpis.some((k) => k.label === "surveyReport.kpis.enps")).toBe(true);
  });

  it("names the weakest dimension in the insights and the plan", () => {
    const rep = analyzeAggregated(input("none"), t);
    const worst = rep.dims[rep.dims.length - 1];
    expect(
      rep.insights.some(
        (s) => s.startsWith("surveyReport.insights.concern") && s.includes(worst.name),
      ),
    ).toBe(true);
    if (worst.fav < 75)
      expect(rep.plan.general.some((p) => p.focus.includes(worst.name))).toBe(true);
  });

  it("only shows groups the server left visible and counts the hidden ones", () => {
    const small = [...raw, ...generate(MIN_GROUP - 1, 7, ["Legales"])];
    const rep = analyzeAggregated(
      { ...input("department"), results: aggregate(small, "department") },
      t,
    );
    expect(rep.groups.map((g) => g.key)).not.toContain("Legales");
    expect(rep.hiddenGroups).toBe(1);
    for (const g of rep.groups) {
      expect(g.responses).toBeGreaterThanOrEqual(MIN_GROUP);
      const vals = scaleValues(
        small.filter((r) => r.area === g.key),
        ["q-lead-1", "q-lead-2", "q-rec-1", "q-comp-1"],
      );
      expect(g.fav).toBe(refFav(vals).fav);
    }
  });

  it("keeps the comments of the server without attributes or re-ordering", () => {
    const rep = analyzeAggregated(input("department"), t);
    const agg = aggregate(raw, "department").questions.find((q) => q.id === "q-txt")!;
    expect(rep.comments[0].comments).toEqual(agg.comments);
    expect(Object.keys(rep.comments[0]).sort()).toEqual(["comments", "id", "question", "tone"]);
  });

  it("drops suppressed questions instead of showing partial numbers", () => {
    const results = aggregate(raw, "none");
    results.questions[0] = { id: "q-lead-1", suppressed: true };
    const rep = analyzeAggregated({ ...input("none"), results }, t);
    expect(rep.questions.map((q) => q.id)).not.toContain("q-lead-1");
    expect(rep.suppressedQuestions).toEqual(["q-lead-1"]);
  });

  it("inverts negative statements", () => {
    const qs: SurveyQuestion[] = [
      { id: "neg", type: "scale", text: "Me estresa.", dimension: "wellbeing", tone: "negative" },
    ];
    const results: Extract<AggregatedResults, { status: "ok" }> = {
      status: "ok",
      minGroup: 5,
      n: 6,
      cut: "none",
      hiddenGroups: 0,
      questions: [{ id: "neg", type: "scale", total: { n: 6, dist: { "1": 4, "2": 1, "5": 1 } } }],
    };
    const rep = analyzeAggregated({ results, questions: qs, categoryKey: "pulse" }, t);
    expect(rep.overall.fav).toBe(83);
    expect(rep.questions[0].dist).toEqual([4, 1, 0, 0, 1]);
  });

  it("compares with the previous edition by dimension key", () => {
    const prevRaw = generate(30, 2025, AREAS);
    const rep = analyzeAggregated(
      {
        ...input("none"),
        previous: { name: "Clima 2025", results: aggregate(prevRaw, "none"), questions: QUESTIONS },
      },
      t,
    );
    const scaleIds = QUESTIONS.filter((q) => q.type === "scale").map((q) => q.id);
    expect(rep.comparison?.name).toBe("Clima 2025");
    expect(rep.comparison?.delta).toBe(
      refFav(scaleValues(raw, scaleIds)).fav - refFav(scaleValues(prevRaw, scaleIds)).fav,
    );
    expect(rep.insights.some((s) => s.startsWith("surveyReport.insights.comparison"))).toBe(true);
  });

  it("uses real participation only when it is given", () => {
    expect(analyzeAggregated(input("none"), t).participation).toBeNull();
    const rep = analyzeAggregated(input("none", { participation: { invited: 50 } }), t);
    expect(rep.participation).toBe(74);
    expect(rep.kpis[0].label).toBe("surveyReport.kpis.participation");
  });
});

describe("climateFromAggregated", () => {
  it("summarizes favorability, eNPS and visible departments", () => {
    const results = aggregate(raw, "department");
    const c = climateFromAggregated(results, QUESTIONS, { Comercial: "Comercial" });
    const full = analyzeAggregated(input("department"), t);
    expect(c.favorability).toBe(full.overall.fav);
    expect(c.enps).toBe(full.nps[0].score);
    expect(c.departments.length).toBe(full.groups.length);
    expect(c.departments.find((d) => d.key === "Comercial")?.label).toBe("Comercial");
  });
});
