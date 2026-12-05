import type { SurveyQuestion } from "@/lib/surveys/types";

export type SurveyAnswer = number | boolean | string;
export type SurveyAnswers = Record<string, SurveyAnswer>;

export type QuestionGroup = { key: string | null; questions: SurveyQuestion[] };

/** Groups by dimension keeping the order of first appearance; no dimension → `null` group. */
export function groupByDimension(questions: readonly SurveyQuestion[]): QuestionGroup[] {
  const groups: QuestionGroup[] = [];
  const byKey = new Map<string | null, QuestionGroup>();
  for (const q of questions) {
    const key = q.dimension ?? null;
    let g = byKey.get(key);
    if (!g) {
      g = { key, questions: [] };
      byKey.set(key, g);
      groups.push(g);
    }
    g.questions.push(q);
  }
  return groups;
}

/** Trims texts, drops empty answers and unknown ids; lists required questions left empty. */
export function buildPayload(
  questions: readonly SurveyQuestion[],
  answers: SurveyAnswers,
): { payload: SurveyAnswers; missing: string[] } {
  const payload: SurveyAnswers = {};
  const missing: string[] = [];
  for (const q of questions) {
    let v = answers[q.id];
    if (typeof v === "string") v = v.trim();
    if (v === undefined || v === "") {
      if (q.required) missing.push(q.id);
      continue;
    }
    payload[q.id] = v;
  }
  return { payload, missing };
}

/** Local date and time of a timestamp; callers render it with `suppressHydrationWarning` (TZ drift). */
export function formatSurveyDate(iso: string, lang: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(lang === "en" ? "en-US" : "es-AR", {
    dateStyle: "long",
    timeStyle: "short",
  });
}
