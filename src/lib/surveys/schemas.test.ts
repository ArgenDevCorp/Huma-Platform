import { describe, expect, it } from "vitest";
import { surveyResultsCsv } from "./csv";
import {
  launchSurveyInput,
  resolveSurveyInput,
  surveyAnswersValid,
  surveyQuestions,
} from "./schemas";
import type { AggregatedResults, SurveyQuestion } from "./types";

const QS: SurveyQuestion[] = [
  { id: "a", type: "scale", text: "A", required: true },
  { id: "b", type: "nps", text: "B", required: true },
  { id: "c", type: "yes_no", text: "C" },
  { id: "d", type: "text", text: "D" },
];

describe("surveyQuestions (mirror of private.survey_questions_valid)", () => {
  it("rejects duplicate ids, bad ids, unknown dimensions, extra keys and line breaks", () => {
    expect(surveyQuestions.safeParse(QS).success).toBe(true);
    expect(surveyQuestions.safeParse([...QS, QS[0]]).success).toBe(false);
    expect(surveyQuestions.safeParse([{ id: "A B", type: "scale", text: "x" }]).success).toBe(
      false,
    );
    expect(
      surveyQuestions.safeParse([{ id: "x", type: "scale", text: "x", dimension: "Liderazgo" }])
        .success,
    ).toBe(false);
    expect(
      surveyQuestions.safeParse([{ id: "x", type: "scale", text: "x", extra: 1 }]).success,
    ).toBe(false);
    expect(surveyQuestions.safeParse([{ id: "x", type: "scale", text: "a\nb" }]).success).toBe(
      false,
    );
    expect(surveyQuestions.safeParse([]).success).toBe(false);
  });
});

describe("surveyAnswersValid (mirror of private.survey_answers_valid)", () => {
  it("accepts valid answers and trims text", () => {
    expect(surveyAnswersValid(QS, { a: 5, b: 0, c: false, d: "  hola " })).toEqual({
      a: 5,
      b: 0,
      c: false,
      d: "hola",
    });
  });
  it.each([
    [{ b: 3 }],
    [{ a: 6, b: 3 }],
    [{ a: 2.5, b: 3 }],
    [{ a: 1, b: 11 }],
    [{ a: 1, b: 3, c: "yes" }],
    [{ a: 1, b: 3, d: "   " }],
    [{ a: 1, b: 3, d: "x".repeat(2001) }],
    [{ a: 1, b: 3, zz: 1 }],
  ])("rejects %j", (answers) => {
    expect(surveyAnswersValid(QS, answers)).toBeNull();
  });
});

describe("launchSurveyInput", () => {
  const base = {
    templateId: null,
    name: "Clima 2026",
    categoryKey: "climate",
    questions: QS,
    audience: { type: "all" },
    closesAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
  };
  it("defaults reminders to 3 days before closing", () => {
    expect(launchSurveyInput.parse(base).reminderOffsetsDays).toEqual([3]);
  });
  it("enforces the 1 hour to 90 days window and no lifecycle category", () => {
    const soon = new Date(Date.now() + 30 * 60_000).toISOString();
    const far = new Date(Date.now() + 91 * 86_400_000).toISOString();
    expect(launchSurveyInput.safeParse({ ...base, closesAt: soon }).success).toBe(false);
    expect(launchSurveyInput.safeParse({ ...base, closesAt: far }).success).toBe(false);
    expect(launchSurveyInput.safeParse({ ...base, categoryKey: "lifecycle" }).success).toBe(false);
    expect(
      launchSurveyInput.safeParse({ ...base, audience: { type: "departments", ids: [] } }).success,
    ).toBe(false);
  });
});

describe("public inputs", () => {
  it("bounds the token length (the format check happens before hashing)", () => {
    expect(resolveSurveyInput.safeParse({ token: "x".repeat(201) }).success).toBe(false);
  });
});

describe("surveyResultsCsv (decision 4)", () => {
  const t = (k: string) => k.split(".").pop() ?? k;
  const results: Extract<AggregatedResults, { status: "ok" }> = {
    status: "ok",
    minGroup: 5,
    n: 12,
    cut: "department",
    hiddenGroups: 1,
    questions: [
      {
        id: "a",
        type: "scale",
        total: { n: 12, dist: { "1": 1, "3": 3, "4": 4, "5": 4 } },
        groups: [
          { key: "d1", n: 7, dist: { "4": 3, "5": 4 } },
          { key: null, suppressed: true },
        ],
      },
      { id: "b", suppressed: true },
      { id: "d", type: "text", suppressed: false, comments: ["=HYPERLINK(1)"] },
    ],
  };
  const qs: SurveyQuestion[] = [
    { id: "a", type: "scale", text: "=cmd|calc" },
    { id: "b", type: "nps", text: "B" },
    { id: "d", type: "text", text: "D" },
  ];
  const csv = surveyResultsCsv(results, qs, { d1: "@Ventas" }, t);
  const lines = csv.split("\r\n");

  it("has one row per question × group and never comments", () => {
    expect(lines).toHaveLength(1 + 3 + 1);
    expect(csv).not.toContain("HYPERLINK");
  });
  it("hides suppressed groups and questions with a dash", () => {
    expect(lines[3]).toContain('"hiddenGroup","—","—","—","—"');
    expect(lines[4]).toBe('"B","total","—","—","—","—"');
  });
  it("computes shares and neutralizes formulas", () => {
    expect(lines[1]).toBe(`"'=cmd|calc","total","67%","25%","8%","12"`);
    expect(lines[2]).toBe(`"'=cmd|calc","'@Ventas","100%","0%","0%","7"`);
  });
});
