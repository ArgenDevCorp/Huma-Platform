/**
 * Survey analysis over aggregated distributions (docs/B5-DESIGN.md §4.3, decision 10). Same
 * rules as the old browser `analyzeSurvey` (favorability 4–5 / 3 / 1–2, eNPS = %9–10 − %0–6,
 * rule-based insights, action plan, comparison with the previous edition), but it receives
 * the output of `survey_results`: individual answers never leave the database. Pure (the
 * translator is a parameter), so it runs in a server function and in unit tests.
 */
import { ACTION_KEYS, dimensionLabelKey, isDimensionKey } from "./dimensions";
import { DEFAULT_MIN_GROUP, parseMinGroup } from "./identity";
import type {
  AggregatedQuestion,
  AggregatedResults,
  Distribution,
  SurveyCut,
  SurveyQuestion,
} from "./types";

export type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** Kept for callers without a campaign at hand; reports use `minGroup` from the results. */
export const MIN_GROUP = DEFAULT_MIN_GROUP;

export type Favorability = { fav: number; neu: number; unf: number; mean: number; n: number };
export type QuestionResult = Favorability & {
  id: string;
  text: string;
  dimension: string;
  dimensionLabel: string;
  dist: number[];
};
export type NpsResult = {
  id: string;
  label: "eNPS" | "NPS";
  score: number;
  promoters: number;
  passives: number;
  detractors: number;
  n: number;
};
export type YesNoResult = { id: string; text: string; yes: number; n: number };
export type DimensionResult = Favorability & { key: string; name: string };
export type GroupResult = {
  key: string;
  name: string;
  responses: number;
  invited: number | null;
  participation: number | null;
  fav: number | null;
  dims: Record<string, number | null>;
};
export type Kpi = { label: string; value: string; hint: string };
export type CommentResult = {
  id: string;
  question: string;
  tone: "positive" | "negative";
  comments: string[];
};

export type ParticipationInput = {
  invited: number;
  groups?: { key: string | null; invited: number | null; responded: number | null }[];
};

export type AnalysisInput = {
  results: Extract<AggregatedResults, { status: "ok" }>;
  /** Frozen question copy of the campaign (texts, types). */
  questions: readonly SurveyQuestion[];
  categoryKey: string;
  /** Names of the groups of the cut (department / location / tenure band), by key. */
  groupLabels?: Record<string, string>;
  participation?: ParticipationInput | null;
  previous?: { name: string; results: AggregatedResults; questions: readonly SurveyQuestion[] };
};

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

/** Scale distribution as counts for 1..5, inverted when the statement is negative. */
function scaleCounts(dist: Distribution | undefined, tone?: string): number[] {
  const counts = [1, 2, 3, 4, 5].map((k) => Math.max(0, Number(dist?.[String(k)] ?? 0) || 0));
  return tone === "negative" ? counts.reverse() : counts;
}

function favorabilityOf(counts: number[]): Favorability {
  const n = counts.reduce((s, c) => s + c, 0);
  const fav = counts[3] + counts[4];
  const unf = counts[0] + counts[1];
  const sum = counts.reduce((s, c, i) => s + c * (i + 1), 0);
  return {
    fav: pct(fav, n),
    unf: pct(unf, n),
    neu: n ? 100 - pct(fav, n) - pct(unf, n) : 0,
    mean: n ? Math.round((sum / n) * 10) / 10 : 0,
    n,
  };
}

const addCounts = (a: number[], b: number[]) => a.map((v, i) => v + b[i]);
const ZERO = [0, 0, 0, 0, 0];

type Scale = { q: SurveyQuestion; agg: AggregatedQuestion; dim: string };

function scaleQuestions(
  results: Extract<AggregatedResults, { status: "ok" }>,
  questions: readonly SurveyQuestion[],
): Scale[] {
  const byId = new Map(results.questions.map((q) => [q.id, q]));
  const out: Scale[] = [];
  for (const q of questions) {
    if (q.type !== "scale") continue;
    const agg = byId.get(q.id);
    if (!agg || agg.suppressed || !agg.total) continue;
    out.push({ q, agg, dim: q.dimension ?? "general" });
  }
  return out;
}

function overallAndDims(scale: Scale[]) {
  const overall = favorabilityOf(
    scale.reduce((acc, s) => addCounts(acc, scaleCounts(s.agg.total?.dist, s.q.tone)), ZERO),
  );
  const dimKeys = Array.from(new Set(scale.map((s) => s.dim)));
  const dims = dimKeys.map((key) => ({
    key,
    ...favorabilityOf(
      scale
        .filter((s) => s.dim === key)
        .reduce((acc, s) => addCounts(acc, scaleCounts(s.agg.total?.dist, s.q.tone)), ZERO),
    ),
  }));
  return { overall, dims };
}

function npsOf(dist: Distribution | undefined) {
  const counts = Array.from({ length: 11 }, (_, k) => Math.max(0, Number(dist?.[String(k)] ?? 0)));
  const n = counts.reduce((s, c) => s + c, 0);
  const promoters = pct(counts[9] + counts[10], n);
  const detractors = pct(
    counts.slice(0, 7).reduce((s, c) => s + c, 0),
    n,
  );
  return {
    promoters,
    detractors,
    passives: 100 - promoters - detractors,
    score: promoters - detractors,
    n,
  };
}

/** Whole report from the aggregated results of a closed campaign (or lifecycle quarter). */
export function analyzeAggregated(input: AnalysisInput, t: Translate) {
  const { results, questions, categoryKey } = input;
  const minGroup = parseMinGroup(results.minGroup);
  const dimName = (key: string) => t(dimensionLabelKey(isDimensionKey(key) ? key : "general"));
  const aggById = new Map(results.questions.map((q) => [q.id, q]));
  const scale = scaleQuestions(results, questions);

  const questionResults: QuestionResult[] = scale.map((s) => {
    const counts = scaleCounts(s.agg.total?.dist);
    return {
      id: s.q.id,
      text: s.q.text,
      dimension: s.dim,
      dimensionLabel: dimName(s.dim),
      dist: counts,
      ...favorabilityOf(scaleCounts(s.agg.total?.dist, s.q.tone)),
    };
  });

  const base = overallAndDims(scale);
  const overall = base.overall;
  const dims: DimensionResult[] = base.dims
    .map((d) => ({ ...d, name: dimName(d.key) }))
    .sort((a, b) => b.fav - a.fav);

  const nps: NpsResult[] = questions
    .filter((q) => q.type === "nps")
    .flatMap((q) => {
      const agg = aggById.get(q.id);
      if (!agg || agg.suppressed || !agg.total) return [];
      return [
        { id: q.id, label: q.dimension === "enps" ? "eNPS" : "NPS", ...npsOf(agg.total.dist) },
      ] as NpsResult[];
    });

  const yesNo: YesNoResult[] = questions
    .filter((q) => q.type === "yes_no")
    .flatMap((q) => {
      const agg = aggById.get(q.id);
      if (!agg || agg.suppressed || !agg.total) return [];
      const yes = Number(agg.total.dist.true ?? 0);
      const no = Number(agg.total.dist.false ?? 0);
      return [{ id: q.id, text: q.text, yes: pct(yes, yes + no), n: yes + no }];
    });

  // Groups of the cut: only the visible ones (the server already applied the 5 minimum,
  // primary and secondary suppression). Hidden groups are only counted.
  const groupKeys: string[] = [];
  for (const s of scale) {
    for (const g of s.agg.groups ?? []) {
      if (g.key !== null && !g.suppressed && !groupKeys.includes(g.key)) groupKeys.push(g.key);
    }
  }
  const partGroups = new Map(
    (input.participation?.groups ?? [])
      .filter((g) => g.key !== null)
      .map((g) => [g.key as string, g]),
  );
  const groups: GroupResult[] = groupKeys
    .map((key) => {
      const visible = scale.flatMap((s) => {
        const g = s.agg.groups?.find((x) => x.key === key && !x.suppressed);
        return g && g.dist ? [{ s, dist: g.dist, n: g.n ?? 0 }] : [];
      });
      const counts = visible.reduce(
        (acc, v) => addCounts(acc, scaleCounts(v.dist, v.s.q.tone)),
        ZERO,
      );
      const responses = Math.max(0, ...visible.map((v) => v.n));
      const part = partGroups.get(key);
      const invited = part?.invited ?? null;
      return {
        key,
        name: input.groupLabels?.[key] ?? key,
        responses,
        invited,
        participation: invited ? pct(responses, invited) : null,
        fav: visible.length ? favorabilityOf(counts).fav : null,
        dims: Object.fromEntries(
          base.dims.map((d) => {
            const dc = visible
              .filter((v) => v.s.dim === d.key)
              .reduce((acc, v) => addCounts(acc, scaleCounts(v.dist, v.s.q.tone)), ZERO);
            const n = dc.reduce((s, c) => s + c, 0);
            return [d.key, n ? favorabilityOf(dc).fav : null];
          }),
        ),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const comments: CommentResult[] = questions
    .filter((q) => q.type === "text")
    .flatMap((q) => {
      const agg = aggById.get(q.id);
      if (!agg || agg.suppressed || !agg.comments?.length) return [];
      return [
        {
          id: q.id,
          question: q.text,
          tone: q.tone ?? "negative",
          // Already shuffled by the database; never re-ordered by arrival.
          comments: agg.comments.map((c) => String(c)),
        },
      ];
    });

  const invited = input.participation?.invited ?? null;
  const participation = invited ? pct(results.n, invited) : null;
  const score = overall.fav;
  const status =
    score >= 75
      ? { label: t("surveyReport.status.solid"), tone: "good" as const }
      : score >= 60
        ? { label: t("surveyReport.status.watch"), tone: "watch" as const }
        : { label: t("surveyReport.status.priority"), tone: "risk" as const };

  const kpis: Kpi[] = [];
  if (invited !== null && participation !== null) {
    kpis.push({
      label: t("surveyReport.kpis.participation"),
      value: `${participation}%`,
      hint: t("surveyReport.kpis.participationHint", { responses: results.n, invited }),
    });
  }
  kpis.push({
    label: t("surveyReport.kpis.favorability"),
    value: `${overall.fav}%`,
    hint: t("surveyReport.kpis.favorabilityHint", {
      neutral: overall.neu,
      unfavorable: overall.unf,
    }),
  });
  for (const n of nps) {
    kpis.push({
      label: n.label === "eNPS" ? t("surveyReport.kpis.enps") : t("surveyReport.kpis.courseNps"),
      value: `${n.score > 0 ? "+" : ""}${n.score}`,
      hint: t("surveyReport.kpis.npsHint", { promoters: n.promoters, detractors: n.detractors }),
    });
  }
  const application = dims.find((d) => d.key === "application");
  if (categoryKey === "training" && application) {
    kpis.push({
      label: t("surveyReport.kpis.intentToApply"),
      value: `${application.fav}%`,
      hint: t("surveyReport.kpis.intentToApplyHint"),
    });
  }
  for (const y of yesNo) {
    kpis.push({
      label: y.text,
      value: `${y.yes}%`,
      hint: t("surveyReport.kpis.responsesHint", { count: y.n }),
    });
  }
  if (kpis.length < 4) {
    kpis.push({
      label: t("surveyReport.kpis.average"),
      value: `${overall.mean}`,
      hint: t("surveyReport.kpis.averageHint"),
    });
  }

  // ---------- Insights (rules) ----------
  const insights: string[] = [];
  const best = dims[0];
  const worst = dims[dims.length - 1];
  if (best && worst && best.key !== worst.key) {
    insights.push(t("surveyReport.insights.strength", { name: best.name, fav: best.fav }));
    insights.push(
      t("surveyReport.insights.concern", { name: worst.name, fav: worst.fav, unf: worst.unf }),
    );
  }
  const lowestQ = [...questionResults].sort((a, b) => a.fav - b.fav)[0];
  if (lowestQ && questionResults.length > 2) {
    insights.push(
      t("surveyReport.insights.lowestStatement", {
        text: lowestQ.text.replace(/\.$/, ""),
        fav: lowestQ.fav,
      }),
    );
  }
  const shown = groups.filter((g) => g.fav !== null);
  const cut: SurveyCut = results.cut;
  if (cut === "tenure") {
    if (shown.length > 1) {
      const hi = [...shown].sort((a, b) => (b.fav ?? 0) - (a.fav ?? 0))[0];
      const lo = [...shown].sort((a, b) => (a.fav ?? 0) - (b.fav ?? 0))[0];
      if ((hi.fav ?? 0) - (lo.fav ?? 0) >= 6) {
        insights.push(
          t("surveyReport.insights.tenureGap", {
            high: hi.name.toLowerCase(),
            gap: (hi.fav ?? 0) - (lo.fav ?? 0),
            low: lo.name.toLowerCase(),
          }),
        );
      }
    }
  } else if (cut !== "none" && shown.length > 1) {
    const low = [...shown].sort((a, b) => (a.fav ?? 0) - (b.fav ?? 0))[0];
    const gap = overall.fav - (low.fav ?? 0);
    if (gap >= 5) {
      const lowDim = Object.entries(low.dims)
        .filter(([, v]) => v !== null)
        .sort((a, b) => (a[1] ?? 0) - (b[1] ?? 0))[0];
      insights.push(
        t("surveyReport.insights.lowArea", {
          name: low.name,
          responses: low.responses,
          gap,
          fav: String(low.fav),
          overall: overall.fav,
          detail:
            lowDim && dims.length > 1
              ? t("surveyReport.insights.lowAreaDetail", {
                  dim: dimName(lowDim[0]),
                  value: String(lowDim[1]),
                })
              : "",
        }),
      );
    }
  }
  for (const n of nps) {
    const read =
      n.score >= 30
        ? t("surveyReport.insights.npsRead.veryGood")
        : n.score >= 10
          ? t("surveyReport.insights.npsRead.positive")
          : n.score >= 0
            ? t("surveyReport.insights.npsRead.neutral")
            : t("surveyReport.insights.npsRead.negative");
    insights.push(
      t("surveyReport.insights.nps", {
        subject:
          n.label === "eNPS"
            ? t("surveyReport.insights.enpsSubject")
            : t("surveyReport.insights.npsSubject"),
        score: `${n.score > 0 ? "+" : ""}${n.score}`,
        read,
        promoters: n.promoters,
        detractors: n.detractors,
      }),
    );
  }
  if (participation !== null) {
    const lowPart = groups
      .filter((g) => g.participation !== null && (g.invited ?? 0) >= minGroup)
      .sort((a, b) => (a.participation ?? 0) - (b.participation ?? 0))[0];
    if (lowPart && participation - (lowPart.participation ?? 0) >= 12) {
      insights.push(
        t("surveyReport.insights.lowParticipation", {
          participation,
          area: lowPart.name,
          areaParticipation: lowPart.participation ?? 0,
        }),
      );
    }
  }

  let comparison: {
    name: string;
    delta: number;
    dims: { key: string; name: string; delta: number }[];
  } | null = null;
  if (input.previous && input.previous.results.status === "ok") {
    const prev = overallAndDims(scaleQuestions(input.previous.results, input.previous.questions));
    if (prev.overall.n > 0) {
      const delta = overall.fav - prev.overall.fav;
      const dimDeltas = dims
        .map((d) => ({
          key: d.key,
          name: d.name,
          delta: d.fav - (prev.dims.find((p) => p.key === d.key)?.fav ?? d.fav),
        }))
        .filter((d) => d.delta !== 0)
        .sort((a, b) => a.delta - b.delta);
      comparison = { name: input.previous.name, delta, dims: dimDeltas };
      const up = dimDeltas[dimDeltas.length - 1];
      const down = dimDeltas[0];
      insights.push(
        t("surveyReport.insights.comparison", {
          name: input.previous.name,
          change:
            delta > 0
              ? t("surveyReport.insights.rose", { delta })
              : delta < 0
                ? t("surveyReport.insights.fell", { delta: -delta })
                : t("surveyReport.insights.unchanged"),
          up:
            up && up.delta > 0
              ? t("surveyReport.insights.dimImproved", { name: up.name, delta: up.delta })
              : "",
          down:
            down && down.delta < 0
              ? t("surveyReport.insights.dimDropped", { name: down.name, delta: -down.delta })
              : "",
        }),
      );
    }
  }

  // ---------- Action plan ----------
  const weakDims = dims
    .filter((d) => d.fav < 75)
    .slice(-2)
    .reverse();
  const plan = {
    general: weakDims.map((d) => {
      const actionKey = isDimensionKey(d.key) ? ACTION_KEYS[d.key] : undefined;
      return {
        focus: t("surveyReport.plan.focus", { name: d.name, fav: d.fav }),
        action: actionKey ? t(actionKey) : t("surveyReport.plan.fallbackAction", { name: d.name }),
      };
    }),
    areas:
      cut === "department" || cut === "location"
        ? shown
            .filter((g) => (g.fav ?? 100) < overall.fav - 4)
            .sort((a, b) => (a.fav ?? 0) - (b.fav ?? 0))
            .slice(0, 2)
            .map((g) => {
              const [dim, val] = Object.entries(g.dims)
                .filter(([, v]) => v !== null)
                .sort((x, y) => (x[1] ?? 0) - (y[1] ?? 0))[0] ?? ["general", g.fav];
              const name = dimName(dim);
              return {
                area: g.name,
                focus: t("surveyReport.plan.focus", { name, fav: String(val) }),
                action: t("surveyReport.plan.areaAction", {
                  area: g.name,
                  dim: name.toLowerCase(),
                }),
              };
            })
        : [],
    closing: t("surveyReport.plan.closing"),
  };

  return {
    responses: results.n,
    minGroup,
    invited,
    participation,
    cut,
    hiddenGroups: results.hiddenGroups,
    overall,
    score,
    status,
    kpis,
    questions: questionResults,
    suppressedQuestions: results.questions.filter((q) => q.suppressed).map((q) => q.id),
    dims,
    nps,
    yesNo,
    groups,
    comments,
    insights,
    plan,
    comparison,
  };
}

export type SurveyAnalysis = ReturnType<typeof analyzeAggregated>;

/** Favorability, eNPS and per-department figures for Analytics (`ClimateSummary`). */
export function climateFromAggregated(
  results: Extract<AggregatedResults, { status: "ok" }>,
  questions: readonly SurveyQuestion[],
  groupLabels: Record<string, string>,
) {
  const scale = scaleQuestions(results, questions);
  const { overall, dims } = overallAndDims(scale);
  const enpsQ = questions.find((q) => q.type === "nps" && q.dimension === "enps");
  const enpsAgg = enpsQ ? results.questions.find((q) => q.id === enpsQ.id) : undefined;
  const enps =
    enpsAgg && !enpsAgg.suppressed && enpsAgg.total ? npsOf(enpsAgg.total.dist).score : null;
  const keys: string[] = [];
  for (const s of scale) {
    for (const g of s.agg.groups ?? []) {
      if (g.key !== null && !g.suppressed && !keys.includes(g.key)) keys.push(g.key);
    }
  }
  const departments = keys.map((key) => {
    const visible = scale.flatMap((s) => {
      const g = s.agg.groups?.find((x) => x.key === key && !x.suppressed);
      return g && g.dist ? [{ s, dist: g.dist, n: g.n ?? 0 }] : [];
    });
    const counts = visible.reduce(
      (acc, v) => addCounts(acc, scaleCounts(v.dist, v.s.q.tone)),
      ZERO,
    );
    return {
      key,
      label: groupLabels[key] ?? key,
      responses: Math.max(0, ...visible.map((v) => v.n)),
      fav: favorabilityOf(counts).fav,
      dims: Object.fromEntries(
        dims.map((d) => {
          const dc = visible
            .filter((v) => v.s.dim === d.key)
            .reduce((acc, v) => addCounts(acc, scaleCounts(v.dist, v.s.q.tone)), ZERO);
          return [d.key, dc.some((c) => c > 0) ? favorabilityOf(dc).fav : null];
        }),
      ),
    };
  });
  return {
    responses: results.n,
    favorability: overall.fav,
    enps,
    dimensions: dims.map((d) => ({ key: d.key, fav: d.fav })).sort((a, b) => b.fav - a.fav),
    departments,
    hiddenGroups: results.hiddenGroups,
  };
}
