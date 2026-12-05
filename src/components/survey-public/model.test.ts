import { describe, expect, it } from "vitest";
import type { SurveyQuestion } from "@/lib/surveys/types";
import { surveyAnswersValid } from "@/lib/surveys/schemas";
import { buildPayload, groupByDimension } from "./model";

const qs: SurveyQuestion[] = [
  { id: "a", type: "scale", text: "A", dimension: "engagement", required: true },
  { id: "b", type: "nps", text: "B", dimension: "enps" },
  { id: "c", type: "scale", text: "C", dimension: "engagement" },
  { id: "d", type: "text", text: "D" },
  { id: "e", type: "yes_no", text: "E" },
];

describe("groupByDimension", () => {
  it("keeps first-appearance order and puts questions without dimension in a null group", () => {
    const g = groupByDimension(qs);
    expect(g.map((x) => x.key)).toEqual(["engagement", "enps", null]);
    expect(g[0].questions.map((q) => q.id)).toEqual(["a", "c"]);
    expect(g[2].questions.map((q) => q.id)).toEqual(["d", "e"]);
  });
});

describe("buildPayload", () => {
  it("reports missing required questions", () => {
    expect(buildPayload(qs, {}).missing).toEqual(["a"]);
  });

  it("trims texts, drops blanks and unknown ids, and passes the server validator", () => {
    const { payload, missing } = buildPayload(qs, {
      a: 4,
      b: 0,
      d: "  hola  ",
      e: false,
      zz: 3,
    });
    expect(missing).toEqual([]);
    expect(payload).toEqual({ a: 4, b: 0, d: "hola", e: false });
    expect(surveyAnswersValid(qs, payload)).toEqual(payload);
    expect(buildPayload(qs, { a: 1, d: "   " }).payload).toEqual({ a: 1 });
  });
});
