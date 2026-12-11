import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  Download,
  EyeOff,
  FileSpreadsheet,
  MessageSquareQuote,
  Target,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { HumaIsotype } from "@/components/huma-logo";
import { SurveyIdentifiedResponses } from "@/components/survey-identified-responses";
import { useModuleAccess } from "@/lib/people/hooks";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { SurveyAnalysis } from "@/lib/surveys/analysis";
import { useExportSurveyCsv, useSurveyResults } from "@/lib/surveys/hooks";
import {
  surveyErrorCode,
  type SurveyCampaignItem,
  type SurveyCut,
  type SurveyIdentityField,
} from "@/lib/surveys/types";
import { joinList } from "@/lib/surveys/identity";

// Reading colors: HUMA palette tones with enough contrast on white.
const SURVEY_COLORS = { fav: "#3A1747", neu: "#C9BFD3", unf: "#D6457F", line2: "#7254C9" };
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
const fmtDate = (iso: string, lang: string) =>
  new Date(iso).toLocaleDateString(lang === "en" ? "en-US" : "es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

const CUTS: { value: SurveyCut; labelKey: string }[] = [
  { value: "none", labelKey: "surveyReport.screen.report.cutNone" },
  { value: "department", labelKey: "surveyReport.screen.report.cutDepartment" },
  { value: "location", labelKey: "surveyReport.screen.report.cutLocation" },
  { value: "tenure", labelKey: "surveyReport.screen.report.cutTenure" },
];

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

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground">
      <EyeOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/**
 * Report of one campaign, computed on the server over aggregated results (`getSurveyResultsFn`):
 * individual answers never reach the browser. One cut at a time; lifecycle campaigns by closed
 * quarter.
 */
export function SurveyReport({ campaign }: { campaign: SurveyCampaignItem }) {
  const { t } = useT();
  // Identified campaigns (platform flag): individual responses for surveys edit only.
  const access = useModuleAccess();
  const identified =
    campaign.identityMode === "identified" && access.surveys === "edit" ? (
      <SurveyIdentifiedResponses campaign={campaign} />
    ) : null;
  const [cut, setCut] = useState<SurveyCut>("none");
  const isLifecycle = campaign.kind !== "one_off";
  const [period, setPeriod] = useState<string | null>(campaign.periods[0] ?? null);
  const results = useSurveyResults(campaign.id, cut, isLifecycle ? period : null);
  const exportCsv = useExportSurveyCsv();

  const controls = (
    <div className="flex flex-wrap items-center gap-3 print:hidden">
      {isLifecycle && campaign.periods.length > 0 && (
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t("surveyReport.screen.campaigns.period")}</span>
          <Select value={period ?? ""} onValueChange={setPeriod}>
            <SelectTrigger className="w-32" aria-label={t("surveyReport.screen.campaigns.period")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {campaign.periods.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
      )}
      <label className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">{t("surveyReport.screen.report.cut")}</span>
        <Select value={cut} onValueChange={(v) => setCut(v as SurveyCut)}>
          <SelectTrigger className="w-40" aria-label={t("surveyReport.screen.report.cut")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CUTS.map((c) => (
              <SelectItem key={c.value} value={c.value}>
                {t(c.labelKey)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
    </div>
  );

  if (isLifecycle && campaign.periods.length === 0) {
    return <Notice>{t("surveyReport.screen.campaigns.noPeriods")}</Notice>;
  }
  if (results.isPending) {
    return <p className="text-sm text-muted-foreground">{t("surveyReport.screen.loading")}</p>;
  }
  if (results.isError || !results.data) {
    return (
      <p className="text-sm text-destructive">
        {t(`surveyReport.screen.errors.${surveyErrorCode(results.error)}`)}
      </p>
    );
  }
  const data = results.data;
  if (data.status !== "ok") {
    return (
      <div className="space-y-3">
        {controls}
        <Notice>
          {data.status === "not_closed"
            ? t("surveyReport.screen.report.notClosed")
            : t("surveyReport.screen.report.insufficient", { min: data.minGroup })}
        </Notice>
        {identified}
      </div>
    );
  }

  const download = () =>
    exportCsv.mutate(
      { campaignId: campaign.id, cut, period: isLifecycle ? period : null },
      {
        onSuccess: () => toast.success(t("surveyReport.screen.report.csvDownloaded")),
        onError: (e) => toast.error(t(`surveyReport.screen.errors.${surveyErrorCode(e)}`)),
      },
    );

  return (
    <div className="space-y-4">
      {controls}
      <ReportBody
        analysis={data.analysis}
        name={isLifecycle && period ? `${data.campaign.name} · ${period}` : data.campaign.name}
        closedAt={isLifecycle ? null : data.campaign.closedAt}
        questionCount={data.analysis.questions.length}
        onDownloadCsv={download}
        downloading={exportCsv.isPending}
        identityFields={campaign.identityMode === "identified" ? campaign.identityFields : null}
      />
      {identified}
    </div>
  );
}

function ReportBody({
  analysis: r,
  name,
  closedAt,
  questionCount,
  onDownloadCsv,
  downloading,
  identityFields,
}: {
  analysis: SurveyAnalysis;
  name: string;
  closedAt: string | null;
  questionCount: number;
  onDownloadCsv: () => void;
  downloading: boolean;
  /** Fields attached to each response when the campaign is identified, else null. */
  identityFields: readonly SurveyIdentityField[] | null;
}) {
  const { t, lang } = useT();
  const ref = useRef<HTMLDivElement | null>(null);
  const dimDelta = (key: string) => r.comparison?.dims.find((d) => d.key === key)?.delta;
  const shownGroups = r.groups.filter((g) => g.fav !== null);
  const groupDims = r.dims;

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

  // Questions grouped by dimension, in survey order.
  const byDim = r.questions.reduce<Record<string, typeof r.questions>>(
    (acc, q) => ((acc[q.dimensionLabel] ??= []).push(q), acc),
    {},
  );
  const hiddenQuestions = r.suppressedQuestions.length;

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
              {t("surveyReport.header.eyebrowAuto")}
            </p>
            <h2 className="mt-1 font-display text-2xl font-extrabold leading-tight text-crema">
              {name}
            </h2>
            <p className="mt-1 text-sm text-crema/75">
              {closedAt
                ? t("surveyReport.screen.report.subtitleClosed", {
                    responses: r.responses,
                    date: fmtDate(closedAt, lang),
                    count: questionCount,
                  })
                : t("surveyReport.screen.report.subtitle", {
                    responses: r.responses,
                    count: questionCount,
                  })}
            </p>
          </div>
          <div className="flex gap-2 print:hidden">
            <Button
              size="sm"
              variant="secondary"
              className="gap-1.5"
              onClick={onDownloadCsv}
              disabled={downloading}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />{" "}
              {t("surveyReport.screen.report.downloadCsv")}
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

      {(r.hiddenGroups > 0 || hiddenQuestions > 0) && (
        <div className="space-y-2">
          {r.hiddenGroups > 0 && (
            <Notice>
              {t("surveyReport.screen.report.hiddenGroups", {
                count: r.hiddenGroups,
                min: r.minGroup,
              })}
            </Notice>
          )}
          {hiddenQuestions > 0 && (
            <Notice>
              {t("surveyReport.screen.report.suppressedQuestions", {
                count: hiddenQuestions,
                min: r.minGroup,
              })}
            </Notice>
          )}
        </div>
      )}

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
      {r.insights.length > 0 && (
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
      )}

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        {/* By dimension */}
        {r.dims.length > 0 && (
          <Section
            title={t("surveyReport.byDimension.title")}
            hint={t("surveyReport.byDimension.hint")}
          >
            <ul className="space-y-3">
              {r.dims.map((d) => {
                const delta = dimDelta(d.key);
                return (
                  <li key={d.key}>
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
        )}

        {/* NPS / Yes-No */}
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
        </div>
      </div>

      {/* By question */}
      {r.questions.length > 0 && (
        <Section
          title={t("surveyReport.byQuestion.title")}
          hint={t("surveyReport.byQuestion.hint")}
        >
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
      )}

      {/* Heatmap by group of the selected cut (only visible groups; hidden ones are counted). */}
      {r.cut !== "none" && shownGroups.length > 0 && (
        <Section
          title={t("surveyReport.screen.report.groupsTitle")}
          hint={t("surveyReport.screen.report.groupsHint", { min: r.minGroup })}
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-separate border-spacing-1 text-xs">
              <thead>
                <tr>
                  <th className="text-left font-semibold text-muted-foreground">
                    {t("surveyReport.screen.report.group")}
                  </th>
                  <th className="font-semibold text-muted-foreground">
                    {t("surveyReport.heatmap.participation")}
                  </th>
                  <th className="font-semibold text-muted-foreground">
                    {t("surveyReport.heatmap.overall")}
                  </th>
                  {groupDims.length > 1 &&
                    groupDims.map((d) => (
                      <th key={d.key} className="font-semibold text-muted-foreground">
                        {d.name}
                      </th>
                    ))}
                </tr>
              </thead>
              <tbody>
                {shownGroups.map((g) => (
                  <tr key={g.key}>
                    <td className="whitespace-nowrap pr-2 text-sm font-medium">{g.name}</td>
                    <td className="text-center text-muted-foreground">
                      {g.participation === null ? "—" : `${g.participation}%`}
                    </td>
                    <td className={cn("rounded-md py-2 text-center font-bold", heat(g.fav))}>
                      {g.fav === null ? "—" : `${g.fav}%`}
                    </td>
                    {groupDims.length > 1 &&
                      groupDims.map((d) => (
                        <td
                          key={d.key}
                          className={cn(
                            "rounded-md py-2 text-center font-semibold",
                            heat(g.dims[d.key] ?? null),
                          )}
                        >
                          {g.dims[d.key] == null ? "—" : `${g.dims[d.key]}%`}
                        </td>
                      ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {/* Comments: shuffled by the database, no attributes, only with 5+ answers. */}
      {r.comments.length > 0 && (
        <Section
          title={t("surveyReport.commentsSection.title")}
          hint={t("surveyReport.screen.report.commentsHint", { min: r.minGroup })}
        >
          <div className="grid gap-4 md:grid-cols-2">
            {r.comments.map((c) => (
              <div key={c.id}>
                <p className="text-sm font-semibold">{c.question}</p>
                <p className="text-xs text-muted-foreground">
                  {t("surveyReport.commentsSection.count", { count: c.comments.length })}
                </p>
                <ul className="mt-2 max-h-96 space-y-2 overflow-y-auto pr-1">
                  {c.comments.map((text, i) => (
                    <li
                      key={i}
                      className={cn(
                        "flex gap-2 whitespace-pre-line break-words rounded-xl p-3 text-sm",
                        c.tone === "positive" ? "bg-lima/25" : "bg-rosa/20",
                      )}
                    >
                      <MessageSquareQuote className="mt-0.5 h-4 w-4 shrink-0 text-ciruela/70" />
                      <span className="flex-1">“{text}”</span>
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

      <Card className="p-3 text-center text-[11px] text-muted-foreground">
        {identityFields && identityFields.length > 0
          ? t("surveyReport.screen.identifiedReportNotice", {
              min: r.minGroup,
              fields: joinList(
                identityFields.map((f) => t(`surveyReport.screen.identity.fields.${f}`)),
                lang,
              ),
            })
          : t("surveyReport.screen.anonymityNotice", { min: r.minGroup })}
      </Card>
    </div>
  );
}
