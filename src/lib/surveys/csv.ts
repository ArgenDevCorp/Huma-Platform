/**
 * Aggregated survey CSV (docs/B5-DESIGN.md §1, decision 4): one row per question × group with
 * favorable / neutral / unfavorable / n, built only from the `survey_results` jsonb. Hidden
 * groups and questions keep a "—" cell. Never one row per person, never comments. Cells go
 * through the shared neutralization of `src/lib/csv.ts`.
 */
import { toCsv } from "@/lib/csv";
import type { Translate } from "./analysis";
import type { AggregatedResults, Distribution, SurveyQuestion } from "./types";

const HIDDEN = "—";

function shares(type: string | undefined, dist: Distribution, n: number): [string, string, string] {
  const c = (k: string) => Number(dist[k] ?? 0);
  const pct = (v: number) => (n ? `${Math.round((v / n) * 100)}%` : "0%");
  if (type === "nps") {
    const prom = c("9") + c("10");
    const det = [0, 1, 2, 3, 4, 5, 6].reduce((s, k) => s + c(String(k)), 0);
    return [pct(prom), pct(n - prom - det), pct(det)];
  }
  if (type === "yes_no") return [pct(c("true")), "", pct(c("false"))];
  return [pct(c("4") + c("5")), pct(c("3")), pct(c("1") + c("2"))];
}

export function surveyResultsCsv(
  results: Extract<AggregatedResults, { status: "ok" }>,
  questions: readonly SurveyQuestion[],
  groupLabels: Record<string, string>,
  t: Translate,
): string {
  const header = [
    t("surveys.csv.question"),
    t("surveys.csv.group"),
    t("surveys.csv.favorable"),
    t("surveys.csv.neutral"),
    t("surveys.csv.unfavorable"),
    t("surveys.csv.n"),
  ];
  const rows: unknown[][] = [header];
  const total = t("surveys.csv.total");
  const hiddenGroup = t("surveys.csv.hiddenGroup");
  const text = new Map(questions.map((q) => [q.id, q]));
  for (const agg of results.questions) {
    const q = text.get(agg.id);
    const type = agg.type ?? q?.type;
    if (type === "text") continue;
    const label = q?.text ?? agg.id;
    if (agg.suppressed || !agg.total) {
      rows.push([label, total, HIDDEN, HIDDEN, HIDDEN, HIDDEN]);
      continue;
    }
    rows.push([label, total, ...shares(type, agg.total.dist, agg.total.n), agg.total.n]);
    for (const g of agg.groups ?? []) {
      if (g.key === null || g.suppressed || !g.dist) {
        rows.push([label, hiddenGroup, HIDDEN, HIDDEN, HIDDEN, HIDDEN]);
      } else {
        rows.push([label, groupLabels[g.key] ?? g.key, ...shares(type, g.dist, g.n), g.n]);
      }
    }
  }
  return toCsv(rows);
}
