import { useRef } from "react";
import { toast } from "sonner";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Download,
  FileSpreadsheet,
  MessageSquareQuote,
  Target,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { HumaIsotype } from "@/components/huma-logo";
import { downloadBlob } from "@/lib/file-store";
import { MIN_GROUP, responsesCsv, type analyzeRun } from "@/lib/survey-results";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type Report = ReturnType<typeof analyzeRun>;

// Reading colors: HUMA palette tones with enough contrast on white.
export const SURVEY_COLORS = { fav: "#3A1747", neu: "#C9BFD3", unf: "#D6457F", line2: "#7254C9" };
const STATUS_STYLE = {
  good: "bg-lima text-ciruela",
  watch: "bg-celeste text-ciruela",
  risk: "bg-rosa text-ciruela",
} as const;
/** Heatmap cell: lime if it is a strength, light blue if mid-range, pink if it is a focus area. */
const heat = (v: number | null) =>
  v === null
    ? "bg-muted/50 text-muted-foreground"
    : v >= 75
      ? "bg-lima text-ciruela"
      : v >= 60
        ? "bg-celeste/60 text-ciruela"
        : "bg-rosa text-ciruela";
const fmtDate = (d: string, lang: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString(lang === "en" ? "en-US" : "es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

function Section({
  title,
  hint,
  children,
  className,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn("rounded-2xl border border-border bg-card p-5 break-inside-avoid", className)}
    >
      <h3 className="font-display text-base font-extrabold">{title}</h3>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Stacked bar unfavorable / neutral / favorable (left to right). */
function StackedBar({ fav, neu, unf }: { fav: number; neu: number; unf: number }) {
  const { t } = useT();
  const parts = [
    { v: unf, c: SURVEY_COLORS.unf, t: "text-white", l: t("surveyReport.answers.unfavorable") },
    { v: neu, c: SURVEY_COLORS.neu, t: "text-ciruela", l: t("surveyReport.answers.neutral") },
    { v: fav, c: SURVEY_COLORS.fav, t: "text-crema", l: t("surveyReport.answers.favorable") },
  ];
  return (
    <div className="flex h-6 w-full overflow-hidden rounded-md text-[11px] font-semibold">
      {parts.map(
        (p) =>
          p.v > 0 && (
            <div
              key={p.l}
              title={`${p.l}: ${p.v}%`}
              className={cn("grid place-items-center", p.t)}
              style={{ width: `${p.v}%`, background: p.c }}
            >
              {p.v >= 8 ? `${p.v}%` : ""}
            </div>
          ),
      )}
    </div>
  );
}

function LegendRow() {
  const { t } = useT();
  return (
    <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
      {[
        [t("surveyReport.answers.unfavorableRange"), SURVEY_COLORS.unf],
        [t("surveyReport.answers.neutralRange"), SURVEY_COLORS.neu],
        [t("surveyReport.answers.favorableRange"), SURVEY_COLORS.fav],
      ].map(([l, c]) => (
        <span key={l} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} />
          {l}
        </span>
      ))}
    </div>
  );
}

export function SurveyReport({ report }: { report: Report }) {
  const { t, lang } = useT();
  const ref = useRef<HTMLDivElement | null>(null);
  const r = report;
  const dimDelta = (name: string) => r.comparison?.dims.find((d) => d.name === name)?.delta;
  const shownAreas = r.areas.filter((a) => a.responses > 0);
  const dimNames = r.dims.map((d) => d.name);

  const printReport = () => {
    const el = ref.current;
    if (!el) return;
    el.classList.add("print-area");
    document.body.dataset.printing = "true";
    const done = () => {
      el.classList.remove("print-area");
      delete document.body.dataset.printing;
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    toast.info(t("surveyReport.printHint"));
    window.print();
  };
  const downloadResponses = () => {
    downloadBlob(
      new Blob(["﻿", responsesCsv(r.run, r.rawResponses)], { type: "text/csv;charset=utf-8" }),
      `${r.run.name.toLowerCase().replace(/[^a-z0-9áéíóúñ]+/gi, "-")}-${t("surveyReport.csvFileSuffix")}.csv`,
    );
    toast.success(t("surveyReport.csvDownloaded"));
  };

  // Questions grouped by dimension, in survey order.
  const byDim = r.questions.reduce<Record<string, typeof r.questions>>(
    (acc, q) => ((acc[q.dimension] ??= []).push(q), acc),
    {},
  );

  return (
    <div ref={ref} className="space-y-4">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl bg-ciruela p-6 text-crema">
        <HumaIsotype
          variant="negative"
          className="pointer-events-none absolute right-6 top-6 hidden h-12 w-[4.5rem] sm:block"
        />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-lima">
              {t("surveyReport.header.eyebrow")}
            </p>
            <h2 className="mt-1 font-display text-2xl font-extrabold leading-tight text-crema">
              {r.run.name}
            </h2>
            <p className="mt-1 text-sm text-crema/75">
              {t("surveyReport.header.subtitle", {
                area: r.run.area,
                date: fmtDate(r.run.date, lang),
                count: r.run.questions.length,
              })}
            </p>
          </div>
          <div className="flex gap-2 print:hidden">
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={downloadResponses}>
              <FileSpreadsheet className="h-3.5 w-3.5" /> {t("surveyReport.header.downloadCsv")}
            </Button>
            <Button
              size="sm"
              className="gap-1.5 bg-lima text-ciruela hover:bg-lima/90"
              onClick={printReport}
            >
              <Download className="h-3.5 w-3.5" /> {t("surveyReport.header.downloadPdf")}
            </Button>
          </div>
        </div>
        <div className="relative mt-6 flex flex-wrap items-end gap-x-8 gap-y-4">
          <div>
            <p className="text-xs text-crema/75">{t("surveyReport.header.overallFavorability")}</p>
            <p className="font-display text-6xl font-extrabold leading-none text-crema">
              {r.score}
              <span className="text-2xl text-crema/70">%</span>
            </p>
          </div>
          <div className="pb-1">
            <span
              className={cn(
                "rounded-full px-3 py-1 text-xs font-bold",
                STATUS_STYLE[r.status.tone],
              )}
            >
              {r.status.label}
            </span>
            {r.comparison && (
              <p className="mt-2 flex items-center gap-1 text-xs text-crema/80">
                {r.comparison.delta >= 0 ? (
                  <TrendingUp className="h-3.5 w-3.5 text-lima" />
                ) : (
                  <TrendingDown className="h-3.5 w-3.5 text-rosa" />
                )}
                {t("surveyReport.header.vsPrevious", {
                  delta: `${r.comparison.delta > 0 ? "+" : ""}${r.comparison.delta}`,
                  name: r.comparison.name,
                })}
              </p>
            )}
          </div>
          <p className="max-w-xs pb-1 text-xs text-crema/70">
            {t("surveyReport.header.scoreExplanation")}
          </p>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {r.kpis.slice(0, 4).map((k) => (
          <div key={k.label} className="rounded-2xl border border-border bg-card p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {k.label}
            </p>
            <p className="mt-1 font-display text-3xl font-extrabold">{k.value}</p>
            <p className="text-xs text-muted-foreground">{k.hint}</p>
          </div>
        ))}
      </div>

      {/* Insights */}
      <Section
        title={t("surveyReport.insightsSection.title")}
        hint={t("surveyReport.insightsSection.hint", { count: r.responses })}
      >
        <ol className="space-y-2.5">
          {r.insights.map((insight, i) => (
            <li key={i} className="flex gap-3 text-sm leading-relaxed">
              <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-lima text-[11px] font-bold text-ciruela">
                {i + 1}
              </span>
              <span>{insight}</span>
            </li>
          ))}
        </ol>
      </Section>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        {/* By dimension */}
        <Section
          title={t("surveyReport.byDimension.title")}
          hint={t("surveyReport.byDimension.hint")}
        >
          <ul className="space-y-3">
            {r.dims.map((d) => {
              const delta = dimDelta(d.name);
              return (
                <li key={d.name}>
                  <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">{d.name}</span>
                    <span className="flex items-baseline gap-2">
                      {delta !== undefined && (
                        <span
                          className={cn(
                            "text-xs font-semibold",
                            delta >= 0 ? "text-ciruela" : "text-destructive",
                          )}
                        >
                          {delta > 0 ? "+" : ""}
                          {delta} pp
                        </span>
                      )}
                      <span className="font-display font-extrabold">{d.fav}%</span>
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${d.fav}%`,
                        background:
                          d.fav >= 75
                            ? SURVEY_COLORS.fav
                            : d.fav >= 60
                              ? SURVEY_COLORS.line2
                              : SURVEY_COLORS.unf,
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>

        {/* NPS / Yes-No / tenure */}
        <div className="space-y-4">
          {r.nps.map((n) => (
            <Section
              key={n.id}
              title={
                n.label === "eNPS"
                  ? t("surveyReport.npsSection.enpsTitle")
                  : t("surveyReport.npsSection.npsTitle")
              }
              hint={t("surveyReport.npsSection.hint")}
            >
              <p className="font-display text-4xl font-extrabold">
                {n.score > 0 ? "+" : ""}
                {n.score}
              </p>
              <div className="mt-3 flex h-6 overflow-hidden rounded-md text-[11px] font-semibold">
                {[
                  {
                    v: n.detractors,
                    c: SURVEY_COLORS.unf,
                    t: "text-white",
                    l: t("surveyReport.npsSection.detractors"),
                  },
                  {
                    v: n.passives,
                    c: SURVEY_COLORS.neu,
                    t: "text-ciruela",
                    l: t("surveyReport.npsSection.passives"),
                  },
                  {
                    v: n.promoters,
                    c: SURVEY_COLORS.fav,
                    t: "text-crema",
                    l: t("surveyReport.npsSection.promoters"),
                  },
                ].map(
                  (p) =>
                    p.v > 0 && (
                      <div
                        key={p.l}
                        title={`${p.l}: ${p.v}%`}
                        className={cn("grid place-items-center", p.t)}
                        style={{ width: `${p.v}%`, background: p.c }}
                      >
                        {p.v >= 10 ? `${p.v}%` : ""}
                      </div>
                    ),
                )}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {t("surveyReport.npsSection.breakdown", {
                  detractors: n.detractors,
                  passives: n.passives,
                  promoters: n.promoters,
                })}
              </p>
            </Section>
          ))}
          {r.yesNo.map((y) => (
            <Section key={y.id} title={y.text}>
              <p className="font-display text-4xl font-extrabold">
                {y.yes}%
                <span className="ml-2 text-sm font-normal text-muted-foreground">
                  {t("surveyReport.yesNo.answeredYes")}
                </span>
              </p>
            </Section>
          ))}
          {r.tenureGroups.some((g) => g.fav !== null) && (
            <Section
              title={t("surveyReport.tenureSection.title")}
              hint={t("surveyReport.tenureSection.hint", { min: MIN_GROUP })}
            >
              <ul className="space-y-2 text-sm">
                {r.tenureGroups.map((g) => (
                  <li key={g.name} className="flex items-center gap-3">
                    <span className="w-28 shrink-0 text-muted-foreground">{g.name}</span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
                      {g.fav !== null && (
                        <div
                          className="h-full rounded-full bg-ciruela"
                          style={{ width: `${g.fav}%` }}
                        />
                      )}
                    </div>
                    <span className="w-10 text-right font-semibold">
                      {g.fav === null ? "—" : `${g.fav}%`}
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      </div>

      {/* By question */}
      <Section title={t("surveyReport.byQuestion.title")} hint={t("surveyReport.byQuestion.hint")}>
        <LegendRow />
        <div className="mt-4 space-y-5">
          {Object.entries(byDim).map(([dim, qs]) => (
            <div key={dim}>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {dim}
              </p>
              <ul className="space-y-3">
                {qs.map((q) => (
                  <li
                    key={q.id}
                    className="grid gap-1.5 md:grid-cols-[1fr_minmax(220px,40%)] md:items-center md:gap-4"
                  >
                    <p className="text-sm">
                      {q.text}{" "}
                      <span className="text-xs text-muted-foreground">
                        {t("surveyReport.byQuestion.mean", { mean: q.mean })}
                      </span>
                    </p>
                    <StackedBar fav={q.fav} neu={q.neu} unf={q.unf} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      {/* Heatmap by area */}
      {shownAreas.length > 1 && (
        <Section
          title={t("surveyReport.heatmap.title")}
          hint={t("surveyReport.heatmap.hint", { min: MIN_GROUP })}
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-separate border-spacing-1 text-xs">
              <thead>
                <tr>
                  <th className="text-left font-semibold text-muted-foreground">
                    {t("surveyReport.heatmap.area")}
                  </th>
                  <th className="font-semibold text-muted-foreground">
                    {t("surveyReport.heatmap.participation")}
                  </th>
                  <th className="font-semibold text-muted-foreground">
                    {t("surveyReport.heatmap.overall")}
                  </th>
                  {dimNames.length > 1 &&
                    dimNames.map((d) => (
                      <th key={d} className="font-semibold text-muted-foreground">
                        {d}
                      </th>
                    ))}
                </tr>
              </thead>
              <tbody>
                {shownAreas.map((a) => (
                  <tr key={a.name}>
                    <td className="whitespace-nowrap pr-2 text-sm font-medium">{a.name}</td>
                    <td className="text-center text-muted-foreground">{a.participation}%</td>
                    <td className={cn("rounded-md py-2 text-center font-bold", heat(a.fav))}>
                      {a.fav === null ? "—" : `${a.fav}%`}
                    </td>
                    {dimNames.length > 1 &&
                      dimNames.map((d) => (
                        <td
                          key={d}
                          className={cn(
                            "rounded-md py-2 text-center font-semibold",
                            heat(a.dims[d] ?? null),
                          )}
                        >
                          {a.dims[d] == null ? "—" : `${a.dims[d]}%`}
                        </td>
                      ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {/* Evolution */}
      {r.trend.length > 1 && (
        <Section title={t("surveyReport.trend.title")} hint={t("surveyReport.trend.hint")}>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={r.trend} margin={{ left: -10, right: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis
                  dataKey="name"
                  fontSize={11}
                  stroke="var(--muted-foreground)"
                  tickFormatter={(v: string) => v.replace(/^.*· /, "")}
                />
                <YAxis fontSize={11} stroke="var(--muted-foreground)" unit="%" domain={[0, 100]} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line
                  type="monotone"
                  dataKey="fav"
                  name={t("surveyReport.trend.favorability")}
                  stroke={SURVEY_COLORS.fav}
                  strokeWidth={3}
                  dot={{ r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="participation"
                  name={t("surveyReport.trend.participation")}
                  stroke={SURVEY_COLORS.line2}
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Section>
      )}

      {/* Comments */}
      {r.comments.some((c) => c.total > 0) && (
        <Section
          title={t("surveyReport.commentsSection.title")}
          hint={t("surveyReport.commentsSection.hint")}
        >
          <div className="grid gap-4 md:grid-cols-2">
            {r.comments
              .filter((c) => c.total > 0)
              .map((c) => (
                <div key={c.id}>
                  <p className="text-sm font-semibold">{c.question}</p>
                  <p className="text-xs text-muted-foreground">
                    {t("surveyReport.commentsSection.count", { count: c.total })}
                  </p>
                  <ul className="mt-2 space-y-2">
                    {c.top.map((item) => (
                      <li
                        key={item.text}
                        className={cn(
                          "flex gap-2 rounded-xl p-3 text-sm",
                          c.tone === "valora" ? "bg-lima/25" : "bg-rosa/20",
                        )}
                      >
                        <MessageSquareQuote className="mt-0.5 h-4 w-4 shrink-0 text-ciruela/70" />
                        <span className="flex-1">“{item.text}”</span>
                        {item.count > 1 && (
                          <span className="shrink-0 text-xs font-semibold text-muted-foreground">
                            ×{item.count}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
          </div>
        </Section>
      )}

      {/* Action plan */}
      <section className="rounded-2xl border-2 border-ciruela bg-card p-5 break-inside-avoid">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-ciruela text-lima">
            <Target className="h-4 w-4" />
          </span>
          <div>
            <h3 className="font-display text-base font-extrabold">
              {t("surveyReport.planSection.title")}
            </h3>
            <p className="text-xs text-muted-foreground">{t("surveyReport.planSection.hint")}</p>
          </div>
        </div>
        <ol className="mt-4 space-y-3">
          {[
            ...r.plan.general.map((p) => ({ tag: p.focus, text: p.action })),
            ...r.plan.areas.map((p) => ({ tag: `${p.area} · ${p.focus}`, text: p.action })),
            { tag: t("surveyReport.planSection.closingTag"), text: r.plan.closing },
          ].map((p, i) => (
            <li key={i} className="flex gap-3">
              <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-lima text-xs font-bold text-ciruela">
                {i + 1}
              </span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {p.tag}
                </p>
                <p className="text-sm leading-relaxed">{p.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <p className="text-center text-[11px] text-muted-foreground">
        {t("surveyReport.demoFootnote")}
      </p>
    </div>
  );
}
