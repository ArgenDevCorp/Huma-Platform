import { createFileRoute, Link, useRouteContext } from "@tanstack/react-router";
import { usePulseParticipation } from "@/lib/onboarding-health/hooks";
import { toCsv } from "@/lib/csv";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { useEffect, useMemo, useState, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { useModuleAccess, useOrgToday } from "@/lib/people/hooks";
import { buildAnalyticsModel, type AnalyticsModel } from "@/lib/analytics/people";
import { useAnalyticsPeople } from "@/lib/analytics/hooks";
import {
  DEFAULT_GOALS,
  GOAL_RANGES,
  buildAlerts,
  climateSummaryOf,
  climateVsTurnover,
  goalStatus,
  goalsDraftOf,
  goalsToServer,
  goalsLoad,
  reseedGoalsDraft,
  parseGoalsDraft,
  type GoalsDraft,
  turnoverCost,
  type Direction,
  type Goals,
  type KpiKey,
} from "@/lib/analytics-model";
import { clearLegacyAnalyticsStorage } from "@/lib/legacy-storage";
import {
  useAnalyticsClimate,
  useAnalyticsGoals,
  useSetAnalyticsGoals,
  useSurveyCampaigns,
} from "@/lib/surveys/hooks";
import { downloadBlob } from "@/lib/file-store";
import { useOrganizationSettings } from "@/lib/admin/hooks";
import { translate, useT, type TranslateVars } from "@/lib/i18n";
import {
  monthYearOf,
  periodYears,
  rangeForSelects,
  presetRange,
  type MonthValue,
  type PeriodRange,
} from "@/lib/analytics/period";
import {
  chartLabel,
  isLabelledPoint,
  pairedLabelSide,
  payrollLabelPlan,
} from "@/lib/analytics/chart-labels";
import { analyticsLocale, formatDay, formatDecimal, labelPillWidth } from "@/lib/analytics/format";
import { infoKey, kpiInfoKeys, type AnalyticsInfoId } from "@/lib/analytics/info";
import { InfoHint } from "@/components/info-hint";
import { PeriodFilter } from "@/components/analytics/period-filter";
import { Switch } from "@/components/ui/switch";
import {
  TrendingDown,
  TrendingUp,
  Users,
  UserMinus,
  UserPlus,
  Repeat,
  Clock,
  Hourglass,
  Sparkles,
  CheckCircle2,
  Activity,
  Award,
  Download,
  AlertTriangle,
  Target,
  Pencil,
} from "lucide-react";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartCard } from "@/components/chart-card";

export const Route = createFileRoute("/dashboard/analytics")({
  head: () => humaHead(translate("analytics.meta.title"), translate("analytics.meta.description")),
  component: Analytics,
  pendingComponent: () => <PeopleNotice messageKey="people.loading" />,
  errorComponent: () => <PeopleNotice messageKey="people.errors.failed" />,
});

/** Page title plus a single message (loading, error, empty roster or no access). */
function PeopleNotice({ messageKey, vars }: { messageKey: string; vars?: TranslateVars }) {
  const { t } = useT();
  return (
    <div className="space-y-10">
      <PageTitle>{t("analytics.pageTitle")}</PageTitle>
      <Card className="p-6 text-center text-sm text-muted-foreground">{t(messageKey, vars)}</Card>
    </div>
  );
}

// ---------- Brief palette: plum, lime, pink, lilac and light blue (data and UI) ----------
const VIOLET = "#3A1747"; // plum
const VIOLET_SOFT = "#7254C9"; // violet (darkened lilac) · 5.5:1
const VIOLET_GHOST = "#8A7799"; // muted plum, for "previous year" · 4:1
const TURQ = "#3E77BD"; // blue (darkened light blue) · 4.6:1
const TURQ_SOFT = "#6E8A0A"; // darkened lime · 4:1
const TURQ_GHOST = "#F6FEC7";
const ROSE = "#D6457F"; // deep pink · 4.2:1

// Payroll, turnover, hires, composition, onboarding and insights data are computed
// in public.analytics_people (src/lib/analytics/people.ts builds the page model).
const KPI_ICONS: Record<KpiKey, typeof Users> = {
  payroll: Users,
  hires: UserPlus,
  exits: UserMinus,
  turnover: Repeat,
  net: Activity,
  tenure: Clock,
  toExit: Hourglass,
  onb: CheckCircle2,
};
// Unit of the change: percentage, percentage points or people.
const DELTA_UNIT: Record<KpiKey, string> = {
  payroll: "%",
  hires: "%",
  exits: "%",
  turnover: " pp",
  net: "",
  tenure: "%",
  toExit: "%",
  onb: " pp",
};

/** "?" of the onboarding KPIs, in the order of `onbKpis`. */
const ONB_KPI_INFO = ["onbInProgress", "onbStarted", "onbCompleted", "onbRate"] as const;

const PALETTE = [VIOLET, VIOLET_SOFT, ROSE, TURQ, TURQ_SOFT, VIOLET_GHOST];

// ---------- Helpers ----------
/** ResponsiveContainer that also hands its current width to the chart (labels that need room). */
function MeasuredChart({ children }: { children: (width: number) => ReactElement }) {
  const [width, setWidth] = useState(0);
  return (
    <ResponsiveContainer width="100%" height="100%" onResize={(w) => setWidth(w)}>
      {children(width)}
    </ResponsiveContainer>
  );
}

/**
 * Data label on a small card-coloured pill (pure SVG, so the PNG / SVG downloads keep it). The
 * payroll line uses it over the hires / exits bars: their labels can sit at the same height, and
 * plain text would fuse into a wrong number ("6" + "286" read as "6286").
 */
function PillLabel({
  x,
  y,
  text,
  stroke,
}: {
  x?: number | string;
  y?: number | string;
  text: string;
  stroke: string;
}) {
  const cx = Number(x);
  const cy = Number(y);
  if (!text || !Number.isFinite(cx) || !Number.isFinite(cy)) return null;
  const w = labelPillWidth(text);
  return (
    <g>
      <rect
        x={cx - w / 2}
        y={cy - 25}
        width={w}
        height={17}
        rx={8.5}
        fill="var(--card)"
        stroke={stroke}
        strokeWidth={1}
      />
      <text
        x={cx}
        y={cy - 12.5}
        textAnchor="middle"
        fontSize={11}
        fontWeight={600}
        fill="var(--foreground)"
      >
        {text}
      </text>
    </g>
  );
}

/** Pie leader line, drawn only for slices that have a value (an empty slice has no label). */
function PieLabelLine(p: {
  value?: unknown;
  points?: { x: number; y: number }[];
  stroke?: string;
}) {
  const [a, b] = p.points ?? [];
  if (!Number(p.value) || !a || !b) return <g />;
  return <path d={`M${a.x},${a.y}L${b.x},${b.y}`} stroke={p.stroke} fill="none" />;
}

function DeltaPill({
  value,
  suffix,
  dir = "neutral",
  unit = "%",
}: {
  value: number;
  suffix: string;
  dir?: Direction;
  unit?: string;
}) {
  const { lang } = useT();
  const Icon = value >= 0 ? TrendingUp : TrendingDown;
  const good = dir === "neutral" ? value >= 0 : dir === "higherGood" ? value >= 0 : value <= 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        good ? "bg-lima text-ciruela" : "bg-rosa text-ciruela",
      )}
    >
      <Icon className="h-3 w-3" />
      {value > 0 ? "+" : ""}
      {formatDecimal(value, analyticsLocale(lang))}
      {unit} {suffix}
    </span>
  );
}

function SectionTitle({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <h2 id={id} className="text-lg font-semibold tracking-tight scroll-mt-24">
      {children}
    </h2>
  );
}

/** Same scale as in Surveys: lime strength, light blue attention, pink focus. */
const heatClass = (v: number | null) =>
  v === null
    ? "bg-muted/50 text-muted-foreground"
    : v >= 75
      ? "bg-lima text-ciruela"
      : v >= 60
        ? "bg-celeste/60 text-ciruela"
        : "bg-rosa text-ciruela";

// Onboarding funnel — taller, gradient, with conversion % between steps
function OnboardingFunnel({ data }: { data: { name: string; value: number }[] }) {
  const { t } = useT();
  const max = data[0].value;
  return (
    <div className="space-y-2 px-2 py-2">
      {data.map((step, i) => {
        const widthPct = (step.value / max) * 100;
        const prev = i > 0 ? data[i - 1].value : null;
        const conv = prev ? Math.round((step.value / prev) * 100) : null;
        const mix = i / Math.max(1, data.length - 1);
        // Gradient color from violet → turquoise
        const bg = `linear-gradient(90deg, color-mix(in srgb, ${VIOLET} ${(1 - mix) * 100}%, ${TURQ} ${mix * 100}%), color-mix(in srgb, ${VIOLET_SOFT} ${(1 - mix) * 100}%, ${TURQ_SOFT} ${mix * 100}%))`;
        return (
          <div key={step.name}>
            {conv != null && (
              <div className="flex items-center justify-center pb-2">
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {t("analytics.funnel.advances", { pct: conv })}
                </span>
              </div>
            )}
            <div className="flex items-center gap-3">
              <div className="w-56 text-right text-sm font-medium text-foreground/80">
                {step.name}
              </div>
              <div className="relative flex-1">
                <div
                  className="flex h-14 items-center justify-end rounded-xl px-4 text-sm font-semibold text-white shadow-sm transition-all"
                  style={{ width: `${Math.max(widthPct, 12)}%`, background: bg }}
                >
                  {t("analytics.funnel.people", { count: step.value })}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------- Section nav ----------
// Tabs: Overview answers the key questions; the detail lives in each tab.
const SECTIONS = [
  { id: "overview", labelKey: "analytics.sections.overview" },
  { id: "payroll", labelKey: "analytics.sections.payroll" },
  { id: "turnover", labelKey: "analytics.sections.turnover" },
  { id: "composition", labelKey: "analytics.sections.composition" },
  { id: "onboarding", labelKey: "analytics.sections.onboarding" },
  { id: "climate", labelKey: "analytics.sections.climate" },
  { id: "all", labelKey: "analytics.sections.all" },
] as const;

const MONTH_LONG_KEYS = [
  "analytics.months.long.jan",
  "analytics.months.long.feb",
  "analytics.months.long.mar",
  "analytics.months.long.apr",
  "analytics.months.long.may",
  "analytics.months.long.jun",
  "analytics.months.long.jul",
  "analytics.months.long.aug",
  "analytics.months.long.sep",
  "analytics.months.long.oct",
  "analytics.months.long.nov",
  "analytics.months.long.dec",
] as const;

// ---------- Page ----------
function Analytics() {
  const { t, lang } = useT();
  const locale = analyticsLocale(lang);
  // People figures are computed on the server (public.analytics_people); "today" is the
  // organization's date.
  const today = useOrgToday();
  const moduleAccess = useModuleAccess();
  const access = moduleAccess.analytics;
  const canEdit = access === "edit";
  // Climate (B5): aggregated results from the server; the cards also need `surveys:view`.
  const climateQuery = useAnalyticsClimate(access !== "none");
  const climate = climateQuery.data;
  // Goals have their own query: a slow or failed climate block never touches them.
  const goalsQuery = useAnalyticsGoals(access !== "none");
  const canSeeClimate = moduleAccess.surveys !== "none" && climate?.status !== "forbidden_surveys";
  const campaignsQuery = useSurveyCampaigns(access !== "none" && moduleAccess.surveys !== "none");
  const campaigns = campaignsQuery.data;
  // Real participation of the continuous first-month campaign (null below 5 answers).
  // B20 (decision 9): without an open B5 campaign, the day-30 check-in response rate of the
  // last 12 months (null below 5 invitations).
  const surveyRate =
    campaigns?.find((c) => c.kind === "lifecycle_onboarding" && c.status === "open")?.participation
      ?.rate ?? null;
  const pulseFrom = useMemo(() => {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCFullYear(d.getUTCFullYear() - 1);
    return d.toISOString().slice(0, 10);
  }, [today]);
  const pulseParticipation = usePulseParticipation(
    pulseFrom,
    today,
    access !== "none" &&
      (moduleAccess.onboarding !== "none" || moduleAccess.analytics !== "none") &&
      surveyRate === null,
  );
  const pulseGroup = pulseParticipation.data?.groups.find(
    (g) => g.audience === "new_hire" && g.stage === "first_month" && g.invited >= 5,
  );
  const firstMonthSurveyRate = surveyRate ?? pulseGroup?.rate ?? null;
  // The period is one contiguous range (see src/lib/analytics/period.ts): "Filtrar por período"
  // sets it with presets or a calendar, the month and year selects set a whole month or year.
  const [period, setPeriod] = useState<PeriodRange>(() => presetRange("thisYear", today));
  const { from, to } = period;
  const [area, setArea] = useState<string>("all");
  const [section, setSection] = useState<(typeof SECTIONS)[number]["id"]>("overview");
  const [downloadOpen, setDownloadOpen] = useState(false);
  // "Mostrar valores": data labels on every chart (also in the PNG / SVG downloads and the PDF).
  const [showValues, setShowValues] = useState(false);
  // Clean PDF report being prepared (rendered off screen, then printed).
  const [report, setReport] = useState<ReportScope | null>(null);
  const { session } = useRouteContext({ from: "/dashboard" });
  const { data: orgSettings } = useOrganizationSettings();
  const companyName =
    orgSettings?.displayName ||
    session.memberships.find((m) => m.organizationId === session.activeOrganizationId)
      ?.organizationName ||
    "HUMA";
  const peopleQuery = useAnalyticsPeople({ from, to, area }, access !== "none");
  const raw = peopleQuery.data;
  // After "Aplicar" the previous period stays on screen until the new one arrives: it is dimmed
  // and the summary download waits, so a PDF / CSV never puts new dates over old numbers.
  const stale = peopleQuery.isPlaceholderData;
  const a = useMemo(
    () => (raw ? buildAnalyticsModel(raw, { area, firstMonthSurveyRate }) : null),
    // lang: the model's labels are translated when it is built.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [raw, area, lang, firstMonthSurveyRate],
  );
  const tooltipStyle = useMemo(
    () => ({
      background: "var(--popover)",
      border: "1px solid var(--border)",
      borderRadius: 8,
      fontSize: 12,
    }),
    [],
  );
  const [goalsOpen, setGoalsOpen] = useState(false);
  // The old browser copy of the goals is no longer read: drop it.
  useEffect(() => clearLegacyAnalyticsStorage(), []);
  const setGoalsMutation = useSetAnalyticsGoals();

  if (access === "none")
    return (
      <PeopleNotice messageKey="shell.noModuleAccess" vars={{ module: t("shell.nav.analytics") }} />
    );
  if (peopleQuery.isError && !a) return <PeopleNotice messageKey="people.errors.failed" />;
  if (!a || !raw) return <PeopleNotice messageKey="people.loading" />;
  if (raw.rosterCount === 0) return <PeopleNotice messageKey="people.empty" />;

  const {
    kpis,
    monthly,
    exitsByAreaDetail,
    exitsByTenure,
    tenureByArea,
    cumulativeTurnover,
    earlyTurnover,
    turnoverByArea,
    turnoverByCountry,
    exitTypes,
    exitReasons,
    hiresByYear,
    byGender,
    byModality,
    byArea,
    byCountry,
    byAge,
    byTenureBuckets,
    birthdaysByMonth,
    growthByArea,
    upcomingAnniversaries,
    onbKpis,
    onbFunnel,
    smartInsights,
  } = a;

  // Climate: the latest closed company-wide climate campaign, aggregated on the server with
  // the minimum of 5 applied there (B5). Nothing is computed from individual answers here.
  const climateOk = canSeeClimate && climate?.status === "ok" ? climate : null;
  const climateCampaign = climateOk
    ? campaigns?.find((c) => c.id === climateOk.campaign.id)
    : undefined;
  const climateParticipation =
    climateOk && climateCampaign && climateCampaign.invitedCount > 0
      ? Math.min(
          100,
          Math.round((climateOk.summary.responses / climateCampaign.invitedCount) * 100),
        )
      : null;
  // Future months: no data (null) instead of 0, so the line does not drop.
  const monthlyChart = monthly.map((m) =>
    m.payroll ? m : { ...m, hires: null, exits: null, payroll: null },
  );
  // Latest month with data: its payroll label is always shown (see isLabelledPoint).
  const lastPayrollIndex = monthlyChart.reduce((last, m, i) => (m.payroll ? i : last), -1);
  const favByArea = (climateOk?.summary.departments ?? [])
    .map((x) => ({ area: x.label, value: x.fav }))
    .sort((x, y) => y.value - x.value);
  const dimensions = (climateOk?.summary.dimensions ?? []).map((d) => ({
    key: d.key,
    dim: t(`surveys.dimension.${d.key}`),
    value: d.fav,
  }));
  const heatmapDims = dimensions;
  const heatmap = (climateOk?.summary.departments ?? []).map((x) => ({
    area: x.label,
    scores: heatmapDims.map((d) => x.dims[d.key] ?? null),
  }));
  const yearOptions = periodYears(today);
  // What the month and year selects show: the month / year the period covers exactly, or their
  // placeholder for a custom range.
  const selects = monthYearOf(period, today);
  const pickMonthYear = (y: string | null, m: MonthValue | null) =>
    setPeriod(rangeForSelects(Number(y ?? to.slice(0, 4)), m ?? "all", today));

  // Each block belongs to a tab.
  const TAB_OF: Record<string, string> = {
    overview: "overview",
    summary: "payroll",
    payroll: "payroll",
    hires: "payroll",
    cohorts: "payroll",
    cost: "turnover",
    turnover: "turnover",
    exits: "turnover",
    composition: "composition",
    onboarding: "onboarding",
    climate: "climate",
    climateTurnover: "climate",
  };

  // ---------- Goals, alerts and cost ----------
  // Every goal and the cost per exit live in `analytics_goals` (OPS-12). Until they load nothing
  // that depends on them is shown or editable (the suggested values only fill the types).
  const goalsState = goalsLoad(goalsQuery);
  const goalsReady = goalsState.status === "ready";
  const goals = goalsState.status === "ready" ? goalsState.goals : DEFAULT_GOALS;
  const goalsPending = (
    <GoalsPending failed={goalsState.status === "error"} onRetry={() => goalsQuery.refetch()} />
  );
  const saveGoals = (g: Goals) => {
    setGoalsMutation.mutate(goalsToServer(g), {
      onSuccess: () => {
        setGoalsOpen(false);
        toast.success(t("analytics.goals.updated"));
      },
      onError: () => toast.error(t("analytics.climateLive.goalsError")),
    });
  };
  const climateSummary = canSeeClimate ? climateSummaryOf(climate) : null;
  const goalRows = goalStatus(a, climateSummary, goals);
  const alerts = buildAlerts(a, climateSummary, goals);
  const cost = turnoverCost(a, goals);
  const cvt = climateVsTurnover(a, climateSummary);
  const sm = a.summary;
  const usd = (n: number) => `USD ${n.toLocaleString(lang === "en" ? "en-US" : "es-AR")}`;
  const growthPct = sm.headcountYearAgo
    ? Math.round(((sm.headcount - sm.headcountYearAgo) / sm.headcountYearAgo) * 100)
    : 0;
  const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;
  const fmtCorrelation = (r: number) =>
    r.toLocaleString(lang === "en" ? "en-US" : "es-AR", { maximumFractionDigits: 2 });
  const questions: {
    q: string;
    value: string;
    small?: boolean;
    answer: string;
    status?: { ok: boolean; label: string };
    tab: (typeof SECTIONS)[number]["id"];
    info: AnalyticsInfoId;
  }[] = [
    {
      q: t("analytics.questions.growing"),
      value: signed(sm.net),
      answer: t("analytics.questions.growingAnswer", {
        hires: sm.hires,
        exits: sm.exits,
        headcount: sm.headcount,
        growth: signed(growthPct),
      }),
      tab: "payroll",
      info: "qGrowing",
    },
    {
      q: t("analytics.questions.leaving"),
      value: `${formatDecimal(sm.turnover, locale)}%`,
      answer: t("analytics.questions.leavingAnswer", { early: sm.earlyShare }),
      status: goalsReady
        ? {
            ok: sm.turnover <= goals.turnover,
            label:
              sm.turnover <= goals.turnover
                ? t("analytics.questions.withinGoalMax", { goal: goals.turnover })
                : t("analytics.questions.aboveGoal", { goal: goals.turnover }),
          }
        : undefined,
      tab: "turnover",
      info: "qLeaving",
    },
    {
      q: t("analytics.questions.why"),
      value: sm.topReason?.name ?? "—",
      small: true,
      answer: sm.exits
        ? t("analytics.questions.whyAnswer", {
            count: sm.topReason?.value ?? 0,
            exits: sm.exits,
            voluntary: sm.voluntaryShare,
          })
        : t("analytics.questions.noExits"),
      tab: "turnover",
      info: "qWhy",
    },
    {
      q: t("analytics.questions.cost"),
      value: goalsReady ? usd(cost.total) : "—",
      small: true,
      answer: goalsReady
        ? t("analytics.questions.costAnswer", {
            exits: sm.exits,
            perExit: usd(goals.costPerExit),
            early: usd(cost.early),
          })
        : goalsState.status === "error"
          ? t("analytics.goals.loadError")
          : t("analytics.goals.loading"),
      tab: "turnover",
      info: "qCost",
    },
    // Without `surveys:view` the climate question is not shown at all.
    ...(canSeeClimate
      ? [
          {
            q: t("analytics.questions.climate"),
            value: climateSummary ? `${climateSummary.fav}%` : "—",
            answer: climateSummary
              ? t("analytics.questions.climateAnswer", {
                  survey: climateSummary.name,
                  enps:
                    climateSummary.enps !== null
                      ? t("analytics.questions.climateEnps", { value: signed(climateSummary.enps) })
                      : "",
                })
              : t("analytics.climateLive.noData"),
            status:
              climateSummary && goalsReady
                ? {
                    ok: climateSummary.fav >= goals.fav,
                    label:
                      climateSummary.fav >= goals.fav
                        ? t("analytics.questions.withinGoalMin", { goal: goals.fav })
                        : t("analytics.questions.belowGoal", { goal: goals.fav }),
                  }
                : undefined,
            tab: "climate" as const,
            info: "qClimate" as const,
          },
        ]
      : []),
  ];

  // Every block of the page: on screen the chosen tab; in the PDF report the chosen scope, with
  // no animation (it would be printed mid-way) and without buttons (data-report-hide).
  const valueLabels = (position: "top" | "right", unit = "", hideZero = false) =>
    showValues ? (
      <LabelList
        position={position}
        fontSize={11}
        fill="var(--foreground)"
        formatter={(v: unknown) => chartLabel(v, locale, unit, hideZero)}
      />
    ) : null;
  // Cumulative turnover: per month, the higher line labels above and the lower one below.
  const pairedLabels = (own: "current" | "prev", other: "current" | "prev") =>
    showValues ? (
      <LabelList
        dataKey={own}
        content={(p) => {
          const row = cumulativeTurnover[Number(p.index)];
          const text = chartLabel(p.value, locale, "%", true);
          const x = Number(p.x);
          const y = Number(p.y);
          if (!row || !text || !Number.isFinite(x) || !Number.isFinite(y)) return null;
          const above = pairedLabelSide(row[own], row[other], own === "current") === "above";
          return (
            <text
              x={x}
              y={above ? y - 8 : y + 16}
              textAnchor="middle"
              fontSize={11}
              fill="var(--foreground)"
            >
              {text}
            </text>
          );
        }}
      />
    ) : null;
  // Room for the labels above the bars and to the right of horizontal ones.
  const chartMargin = showValues ? { top: 20, right: 36, bottom: 5, left: 5 } : undefined;
  const info = (id: AnalyticsInfoId, vars?: TranslateVars) => ({ keys: [infoKey(id)], vars });
  const renderSections = (v: { section: (typeof SECTIONS)[number]["id"]; report: boolean }) => {
    const show = (id: string) => v.section === "all" || TAB_OF[id] === v.section;
    const anim = !v.report;
    return (
      <>
        {/* Overview: key questions, alerts and goals */}
        {show("overview") && (
          <section className="space-y-4">
            <SectionTitle id="overview">{t("analytics.sections.overview")}</SectionTitle>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5" data-stat-grid>
              {questions.map((q) => (
                <Card key={q.q} className="flex flex-col p-5">
                  <div className="flex items-start justify-between gap-1">
                    <p className="text-xs font-semibold text-muted-foreground">{q.q}</p>
                    <InfoHint
                      title={q.q}
                      textKeys={[infoKey(q.info)]}
                      vars={{ cost: goalsReady ? usd(goals.costPerExit) : "—" }}
                      className="-mr-1 -mt-1"
                    />
                  </div>
                  <p
                    className={cn(
                      "mt-2 font-display font-extrabold leading-tight",
                      q.small ? "text-xl" : "text-3xl",
                    )}
                  >
                    {q.value}
                  </p>
                  <p className="mt-1.5 text-sm leading-snug text-foreground/80">{q.answer}</p>
                  {q.status && (
                    <span
                      className={cn(
                        "mt-3 self-start rounded-full px-2.5 py-0.5 text-xs font-semibold",
                        q.status.ok ? "bg-lima text-ciruela" : "bg-rosa text-ciruela",
                      )}
                    >
                      {q.status.label}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setSection(q.tab)}
                    data-report-hide
                    className="mt-auto self-start pt-3 text-xs font-semibold text-primary hover:underline"
                  >
                    {t("analytics.questions.seeDetail")}
                  </button>
                </Card>
              ))}
            </div>

            <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr] [&>*]:min-w-0">
              <Card className="p-5">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-destructive" />
                  <h3 className="font-semibold">{t("analytics.alerts.title")}</h3>
                  <InfoHint title={t("analytics.alerts.title")} textKeys={[infoKey("alerts")]} />
                  <span className="text-xs text-muted-foreground">
                    {t("analytics.alerts.subtitle")}
                  </span>
                </div>
                {!goalsReady ? (
                  goalsPending
                ) : alerts.length ? (
                  <ul className="mt-4 space-y-2.5">
                    {alerts.map((al, i) => (
                      <li
                        key={i}
                        className="flex gap-3 rounded-xl border border-border p-3 text-sm"
                      >
                        <span
                          className={cn(
                            "h-fit shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase",
                            al.level === "high"
                              ? "bg-rosa text-ciruela"
                              : "bg-celeste/70 text-ciruela",
                          )}
                        >
                          {al.level === "high"
                            ? t("analytics.alerts.high")
                            : t("analytics.alerts.medium")}
                        </span>
                        <span className="leading-snug">{al.text}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 rounded-xl bg-lima/30 p-3 text-sm">
                    {t("analytics.alerts.none")}
                  </p>
                )}
              </Card>

              <Card className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Target className="h-4 w-4 text-primary" />
                    <h3 className="font-semibold">{t("analytics.goals.title")}</h3>
                    <InfoHint title={t("analytics.goals.title")} textKeys={[infoKey("goals")]} />
                  </div>
                  {canEdit && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      disabled={!goalsReady}
                      onClick={() => setGoalsOpen(true)}
                      data-report-hide
                    >
                      <Pencil className="h-3.5 w-3.5" /> {t("analytics.goals.edit")}
                    </Button>
                  )}
                </div>
                {!goalsReady ? (
                  goalsPending
                ) : (
                  <ul className="mt-4 space-y-2">
                    {goalRows.map((g) => (
                      <li
                        key={g.key}
                        className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium">{g.label}</p>
                          <p className="text-xs text-muted-foreground">
                            {t("analytics.goals.target", { rule: g.rule })}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-display text-lg font-extrabold">
                            {g.key === "enps" ? signed(g.value) : g.value}
                            {g.unit}
                          </span>
                          <span
                            className={cn(
                              "grid h-6 w-6 place-items-center rounded-full",
                              g.ok ? "bg-lima text-ciruela" : "bg-rosa text-ciruela",
                            )}
                            aria-label={
                              g.ok ? t("analytics.goals.met") : t("analytics.goals.notMet")
                            }
                          >
                            {g.ok ? (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            ) : (
                              <AlertTriangle className="h-3.5 w-3.5" />
                            )}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            <Card className="p-5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                <h3 className="font-semibold">{t("analytics.dataInsightsTitle")}</h3>
                <InfoHint
                  title={t("analytics.dataInsightsTitle")}
                  textKeys={[infoKey("insights")]}
                />
              </div>
              <ol className="mt-4 grid gap-3 md:grid-cols-2">
                {smartInsights.map((insight, i) => (
                  <li key={i} className="flex gap-3 text-sm leading-relaxed">
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-lima text-[11px] font-bold text-ciruela">
                      {i + 1}
                    </span>
                    <span>{insight}</span>
                  </li>
                ))}
              </ol>
            </Card>
          </section>
        )}

        {/* 1. Period indicators */}
        {show("summary") && (
          <section className="space-y-3">
            <SectionTitle id="summary">{t("analytics.summaryTitle")}</SectionTitle>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-stat-grid>
              {kpis.map((k) => {
                const Icon = KPI_ICONS[k.key];
                return (
                  <Card key={k.key} className="p-5">
                    <div className="flex items-start justify-between">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <p className="text-xs text-muted-foreground">{k.label}</p>
                          <InfoHint title={k.label} textKeys={kpiInfoKeys(k.key)} />
                        </div>
                        <p className="mt-1 text-2xl font-bold tracking-tight">{k.value}</p>
                        {k.unit && <p className="text-xs text-muted-foreground">{k.unit}</p>}
                      </div>
                      <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="h-4 w-4" />
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <DeltaPill
                        value={k.monthly}
                        suffix={
                          k.key === "payroll" || k.key === "tenure"
                            ? t("analytics.kpis.vsPrevMonth")
                            : t("analytics.kpis.vsPrevPeriod")
                        }
                        dir={k.dir}
                        unit={DELTA_UNIT[k.key]}
                      />
                      <DeltaPill
                        value={k.yearly}
                        suffix={t("analytics.kpis.vsPrevYear")}
                        dir={k.dir}
                        unit={DELTA_UNIT[k.key]}
                      />
                    </div>
                  </Card>
                );
              })}
            </div>
          </section>
        )}

        {/* 2. Payroll evolution */}
        {show("payroll") && (
          <section className="space-y-3">
            <SectionTitle id="payroll">{t("analytics.payrollSection.title")}</SectionTitle>
            <ChartCard
              title={t("analytics.payrollSection.chartTitle")}
              subtitle={t("analytics.payrollSection.chartSubtitle")}
              data={monthly}
              filename="evolucion-nomina"
              info={info("payrollEvolution")}
            >
              <div className="h-80">
                <MeasuredChart>
                  {(chartWidth) => {
                    // Narrow screens: no bar labels and every few payroll pills (chart-labels.ts).
                    const plan = payrollLabelPlan(chartWidth, monthlyChart.length);
                    return (
                      /* Each measure with its own axis, and months that have not passed yet stay empty. */
                      <ComposedChart data={monthlyChart} margin={chartMargin}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                        <YAxis
                          yAxisId="l"
                          stroke="var(--muted-foreground)"
                          fontSize={12}
                          allowDecimals={false}
                        />
                        <YAxis
                          yAxisId="r"
                          orientation="right"
                          stroke="var(--muted-foreground)"
                          fontSize={12}
                          domain={["dataMin - 10", "dataMax + 10"]}
                          allowDecimals={false}
                        />
                        <Tooltip contentStyle={tooltipStyle} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar
                          isAnimationActive={anim}
                          yAxisId="l"
                          dataKey="hiresPrev"
                          name={t("analytics.payrollSection.hiresPrevYear")}
                          fill={VIOLET_GHOST}
                          radius={[6, 6, 0, 0]}
                        />
                        {/* Labels: none on last year's ghost bars and no zeros, so they never stack. */}
                        <Bar
                          isAnimationActive={anim}
                          yAxisId="l"
                          dataKey="hires"
                          name={t("analytics.payrollSection.hires")}
                          fill={VIOLET}
                          radius={[6, 6, 0, 0]}
                        >
                          {plan.bars && valueLabels("top", "", true)}
                        </Bar>
                        <Bar
                          isAnimationActive={anim}
                          yAxisId="l"
                          dataKey="exits"
                          name={t("analytics.payrollSection.exits")}
                          fill={ROSE}
                          radius={[6, 6, 0, 0]}
                        >
                          {plan.bars && valueLabels("top", "", true)}
                        </Bar>
                        <Line
                          isAnimationActive={anim}
                          yAxisId="r"
                          type="linear"
                          dataKey="payroll"
                          name={t("analytics.payrollSection.endOfMonth")}
                          stroke={TURQ}
                          strokeWidth={2.5}
                          dot={{ r: 3 }}
                          connectNulls={false}
                        >
                          {/* On a pill above the bars' labels, so the two never read as one number. */}
                          {showValues && (
                            <LabelList
                              dataKey="payroll"
                              content={(p) =>
                                isLabelledPoint(
                                  Number(p.index),
                                  lastPayrollIndex,
                                  plan.lineStep,
                                ) ? (
                                  <PillLabel
                                    x={p.x}
                                    y={p.y}
                                    text={chartLabel(p.value, locale)}
                                    stroke={TURQ}
                                  />
                                ) : null
                              }
                            />
                          )}
                        </Line>
                      </ComposedChart>
                    );
                  }}
                </MeasuredChart>
              </div>
            </ChartCard>
          </section>
        )}

        {/* Turnover cost */}
        {show("cost") && (
          <section className="space-y-3">
            <SectionTitle id="cost">{t("analytics.cost.title")}</SectionTitle>
            <Card
              className="grid gap-4 p-5 break-inside-avoid md:grid-cols-[1.2fr_1fr_1fr_1fr] md:items-center"
              data-stat-grid
            >
              <div>
                <div className="flex items-center gap-1">
                  <p className="text-xs text-muted-foreground">{t("analytics.cost.total")}</p>
                  <InfoHint
                    title={t("analytics.cost.total")}
                    textKeys={[infoKey("cost")]}
                    vars={{ cost: goalsReady ? usd(goals.costPerExit) : "—" }}
                  />
                </div>
                <p className="mt-1 font-display text-4xl font-extrabold">
                  {goalsReady ? usd(cost.total) : "—"}
                </p>
                {/* Cost per exit of the organization (`analytics_goals`, OPS-12). */}
                {!goalsReady ? (
                  goalsPending
                ) : (
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs font-medium text-muted-foreground">
                    {t("analytics.cost.assumptionReadOnly", { cost: usd(goals.costPerExit) })}
                    {canEdit && (
                      <Button
                        variant="link"
                        size="sm"
                        className="h-auto p-0 text-xs"
                        onClick={() => setGoalsOpen(true)}
                        data-report-hide
                      >
                        {t("analytics.cost.editAssumption")}
                      </Button>
                    )}
                  </p>
                )}
              </div>
              {[
                {
                  label: t("analytics.cost.resignations"),
                  value: cost.voluntary,
                  hint: t("analytics.cost.resignationsHint", { count: sm.voluntaryExits }),
                },
                {
                  label: t("analytics.cost.early"),
                  value: cost.early,
                  hint: t("analytics.cost.earlyHint", { count: sm.earlyExits }),
                },
                {
                  label: t("analytics.cost.perPerson"),
                  value: sm.headcount ? Math.round(cost.total / sm.headcount) : 0,
                  hint: t("analytics.cost.perPersonHint"),
                },
              ].map((k) => (
                <div key={k.label} className="rounded-xl border border-border p-4">
                  <p className="text-xs text-muted-foreground">{k.label}</p>
                  <p className="mt-1 text-xl font-bold">{goalsReady ? usd(k.value) : "—"}</p>
                  <p className="text-xs text-muted-foreground">{k.hint}</p>
                </div>
              ))}
            </Card>
          </section>
        )}

        {/* 3. Turnover and tenure */}
        {show("turnover") && (
          <section className="space-y-3">
            <SectionTitle id="turnover">{t("analytics.turnover.title")}</SectionTitle>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
              <ChartCard
                title={t("analytics.turnover.byArea")}
                subtitle={t("analytics.turnover.byAreaSubtitle")}
                data={exitsByAreaDetail}
                filename="bajas-por-area"
                info={info("exitsByArea")}
              >
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={exitsByAreaDetail} margin={chartMargin} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis type="number" stroke="var(--muted-foreground)" fontSize={12} />
                      <YAxis
                        dataKey="area"
                        type="category"
                        stroke="var(--muted-foreground)"
                        fontSize={12}
                        width={100}
                      />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar
                        isAnimationActive={anim}
                        dataKey="exits"
                        name={t("analytics.turnover.exits")}
                        fill={VIOLET}
                        radius={[0, 6, 6, 0]}
                      >
                        {valueLabels("right")}
                      </Bar>
                      <Bar
                        isAnimationActive={anim}
                        dataKey="rate"
                        name={t("analytics.turnover.ratePct")}
                        fill={TURQ}
                        radius={[0, 6, 6, 0]}
                      >
                        {valueLabels("right", "%")}
                      </Bar>
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              <ChartCard
                title={t("analytics.turnover.byTenure")}
                subtitle={t("analytics.turnover.byTenureSubtitle")}
                data={exitsByTenure}
                filename="bajas-por-antiguedad"
                info={info("exitsByTenure")}
              >
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={exitsByTenure} margin={chartMargin}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="range" stroke="var(--muted-foreground)" fontSize={12} />
                      <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar
                        isAnimationActive={anim}
                        dataKey="value"
                        name={t("analytics.turnover.exits")}
                        fill={VIOLET}
                        radius={[6, 6, 0, 0]}
                      >
                        {valueLabels("top")}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              <ChartCard
                title={t("analytics.turnover.tenureByArea")}
                subtitle={t("analytics.turnover.inYears")}
                data={tenureByArea}
                filename="permanencia-area"
                info={info("tenureByArea")}
              >
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={tenureByArea} margin={chartMargin} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis type="number" stroke="var(--muted-foreground)" fontSize={12} />
                      <YAxis
                        dataKey="area"
                        type="category"
                        stroke="var(--muted-foreground)"
                        fontSize={11}
                        width={100}
                      />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar
                        isAnimationActive={anim}
                        dataKey="years"
                        fill={TURQ}
                        radius={[0, 6, 6, 0]}
                      >
                        {valueLabels("right")}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              <ChartCard
                title={t("analytics.turnover.cumulative")}
                subtitle={t("analytics.turnover.cumulativeSubtitle")}
                data={cumulativeTurnover}
                filename="rotacion-acumulada"
                info={info("cumulative")}
              >
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={cumulativeTurnover} margin={chartMargin}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                      <YAxis stroke="var(--muted-foreground)" fontSize={12} unit="%" />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Area
                        isAnimationActive={anim}
                        type="monotone"
                        dataKey="prev"
                        name={t("analytics.turnover.prevYear")}
                        stroke={VIOLET_GHOST}
                        strokeDasharray="5 4"
                        strokeWidth={2}
                        fill="none"
                      >
                        {pairedLabels("prev", "current")}
                      </Area>
                      <Area
                        isAnimationActive={anim}
                        type="monotone"
                        dataKey="current"
                        name={t("analytics.turnover.currentYear")}
                        stroke={VIOLET}
                        fill={VIOLET}
                        fillOpacity={0.25}
                      >
                        {pairedLabels("current", "prev")}
                      </Area>
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              <ChartCard
                title={t("analytics.turnover.early")}
                subtitle={t("analytics.turnover.earlySubtitle")}
                data={earlyTurnover}
                filename="rotacion-temprana"
                info={info("early")}
              >
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={earlyTurnover} margin={chartMargin}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                      <YAxis yAxisId="l" stroke="var(--muted-foreground)" fontSize={12} />
                      <YAxis
                        yAxisId="r"
                        orientation="right"
                        stroke="var(--muted-foreground)"
                        fontSize={12}
                        unit="%"
                      />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar
                        isAnimationActive={anim}
                        yAxisId="l"
                        dataKey="exits"
                        name={t("analytics.turnover.earlyExits")}
                        fill={TURQ}
                        radius={[6, 6, 0, 0]}
                      >
                        {valueLabels("top")}
                      </Bar>
                      <Line
                        isAnimationActive={anim}
                        yAxisId="r"
                        type="monotone"
                        dataKey="rate"
                        name={t("analytics.turnover.earlyRate")}
                        stroke={VIOLET}
                        strokeWidth={2}
                      >
                        {valueLabels("top", "%", true)}
                      </Line>
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              <ChartCard
                title={t("analytics.turnover.byCountry")}
                subtitle={t("analytics.turnover.byCountrySubtitle")}
                data={turnoverByCountry}
                filename="rotacion-pais"
                info={info("turnoverByCountry")}
              >
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={turnoverByCountry} margin={chartMargin}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={11} />
                      <YAxis stroke="var(--muted-foreground)" fontSize={12} unit="%" />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar
                        isAnimationActive={anim}
                        dataKey="value"
                        name={t("analytics.turnover.ratePct")}
                        fill={TURQ}
                        radius={[6, 6, 0, 0]}
                      >
                        {valueLabels("top", "%")}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
            </div>
          </section>
        )}

        {/* Exits */}
        {show("exits") && (
          <section className="space-y-3">
            <SectionTitle id="exits">{t("analytics.exits.title")}</SectionTitle>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
              <ChartCard
                title={t("analytics.exits.type")}
                subtitle={t("analytics.exits.typeSubtitle")}
                data={exitTypes}
                filename="tipo-salida"
                info={info("exitTypes")}
              >
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Tooltip contentStyle={tooltipStyle} />
                      <Pie
                        isAnimationActive={anim}
                        data={exitTypes}
                        dataKey="value"
                        nameKey="name"
                        outerRadius={80}
                        innerRadius={45}
                        paddingAngle={2}
                        label={
                          showValues
                            ? (e: { value?: unknown }) => chartLabel(e.value, locale, "", true)
                            : false
                        }
                        // An empty slice gets no label, so no leader line either.
                        labelLine={showValues ? PieLabelLine : false}
                      >
                        {exitTypes.map((_, i) => (
                          <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                        ))}
                      </Pie>
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
              <ChartCard
                title={t("analytics.exits.reasons")}
                data={exitReasons}
                filename="motivos-salida"
                info={info("exitReasons")}
              >
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={exitReasons} margin={chartMargin} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis type="number" stroke="var(--muted-foreground)" fontSize={12} />
                      <YAxis
                        dataKey="name"
                        type="category"
                        stroke="var(--muted-foreground)"
                        fontSize={11}
                        width={130}
                      />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar
                        isAnimationActive={anim}
                        dataKey="value"
                        name={t("analytics.turnover.exits")}
                        fill={VIOLET}
                        radius={[0, 6, 6, 0]}
                      >
                        {valueLabels("right")}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
            </div>
          </section>
        )}

        {/* Hires */}
        {show("hires") && (
          <section className="space-y-3">
            <SectionTitle id="hires">{t("analytics.hires.title")}</SectionTitle>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
              <ChartCard
                title={t("analytics.hires.byYear")}
                subtitle={t("analytics.hires.byYearSubtitle")}
                data={hiresByYear}
                filename="ingresos-anio"
                info={info("hiresByYear")}
                className="lg:col-span-2"
              >
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={hiresByYear} margin={chartMargin}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="year" stroke="var(--muted-foreground)" fontSize={12} />
                      <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar
                        isAnimationActive={anim}
                        dataKey="value"
                        name={t("analytics.payrollSection.hires")}
                        fill={TURQ}
                        radius={[6, 6, 0, 0]}
                      >
                        {valueLabels("top")}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
              <ChartCard
                title={t("analytics.hires.growthByArea")}
                subtitle={t("analytics.hires.growthSubtitle")}
                data={growthByArea}
                filename="crecimiento-area"
                info={info("growthByArea")}
                className="lg:col-span-2"
              >
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={growthByArea} margin={chartMargin}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="area" stroke="var(--muted-foreground)" fontSize={12} />
                      <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar
                        isAnimationActive={anim}
                        dataKey="prev"
                        name={t("analytics.turnover.prevYear")}
                        fill={TURQ_SOFT}
                        radius={[6, 6, 0, 0]}
                      >
                        {valueLabels("top")}
                      </Bar>
                      <Bar
                        isAnimationActive={anim}
                        dataKey="curr"
                        name={t("analytics.hires.current")}
                        fill={VIOLET}
                        radius={[6, 6, 0, 0]}
                      >
                        {valueLabels("top")}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
            </div>
          </section>
        )}

        {/* Cohort retention */}
        {show("cohorts") && (
          <section className="space-y-3">
            <SectionTitle id="cohorts">{t("analytics.cohorts.title")}</SectionTitle>
            <Card className="p-5">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  {t("analytics.cohorts.description")}
                </p>
                <InfoHint title={t("analytics.cohorts.title")} textKeys={[infoKey("cohorts")]} />
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[480px] border-separate border-spacing-1 text-sm">
                  <thead>
                    <tr className="text-xs text-muted-foreground">
                      <th className="text-left font-semibold">{t("analytics.cohorts.cohort")}</th>
                      <th className="font-semibold">{t("analytics.cohorts.hires")}</th>
                      <th className="font-semibold">{t("analytics.cohorts.m3")}</th>
                      <th className="font-semibold">{t("analytics.cohorts.m6")}</th>
                      <th className="font-semibold">{t("analytics.cohorts.m12")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.cohortRetention.map((c) => (
                      <tr key={c.cohort}>
                        <td className="pr-2 font-medium">{c.cohort}</td>
                        <td className="text-center text-muted-foreground">{c.hires}</td>
                        {[c.m3, c.m6, c.m12].map((v, i) => (
                          <td
                            key={i}
                            className={cn(
                              "rounded-md py-2 text-center font-semibold",
                              v === null
                                ? "bg-muted/50 text-muted-foreground"
                                : v >= 90
                                  ? "bg-lima text-ciruela"
                                  : v >= 75
                                    ? "bg-celeste/60 text-ciruela"
                                    : "bg-rosa text-ciruela",
                            )}
                          >
                            {v === null ? "—" : `${v}%`}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </section>
        )}

        {/* 4. Current composition */}
        {show("composition") && (
          <section className="space-y-3">
            <SectionTitle id="composition">{t("analytics.composition.title")}</SectionTitle>
            <div className="grid gap-4 lg:grid-cols-3">
              {[
                {
                  title: t("analytics.composition.byArea"),
                  data: byArea,
                  type: "hbar" as const,
                  file: "comp-area",
                  info: "compArea" as const,
                },
                {
                  title: t("analytics.composition.byCountry"),
                  data: byCountry,
                  type: "hbar" as const,
                  file: "comp-pais",
                  info: "compCountry" as const,
                },
                {
                  title: t("analytics.composition.byAge"),
                  data: byAge,
                  type: "bar" as const,
                  file: "comp-edad",
                  info: "compAge" as const,
                },
                {
                  title: t("analytics.composition.byGender"),
                  data: byGender,
                  type: "hbar" as const,
                  file: "comp-genero",
                  info: "compGender" as const,
                },
                {
                  title: t("analytics.composition.byModality"),
                  data: byModality,
                  type: "hbar" as const,
                  file: "comp-modalidad",
                  info: "compModality" as const,
                },
              ].map((c) => (
                <ChartCard
                  key={c.file}
                  title={c.title}
                  data={c.data}
                  filename={c.file}
                  info={info(c.info)}
                >
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      {c.type === "hbar" ? (
                        <BarChart data={c.data} layout="vertical" margin={{ right: 32 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                          <XAxis
                            type="number"
                            stroke="var(--muted-foreground)"
                            fontSize={12}
                            allowDecimals={false}
                          />
                          <YAxis
                            dataKey="name"
                            type="category"
                            stroke="var(--muted-foreground)"
                            fontSize={11}
                            width={110}
                          />
                          <Tooltip contentStyle={tooltipStyle} />
                          <Bar
                            isAnimationActive={anim}
                            dataKey="value"
                            name={t("analytics.composition.people")}
                            fill={VIOLET}
                            radius={[0, 6, 6, 0]}
                          >
                            {valueLabels("right")}
                          </Bar>
                        </BarChart>
                      ) : (
                        <BarChart data={c.data} margin={chartMargin}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                          <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={12} />
                          <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                          <Tooltip contentStyle={tooltipStyle} />
                          <Bar
                            isAnimationActive={anim}
                            dataKey="value"
                            fill={VIOLET}
                            radius={[6, 6, 0, 0]}
                          >
                            {valueLabels("top")}
                          </Bar>
                        </BarChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                </ChartCard>
              ))}

              <ChartCard
                title={t("analytics.composition.byTenure")}
                data={byTenureBuckets}
                filename="comp-antiguedad"
                info={info("compTenure")}
              >
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={byTenureBuckets} margin={chartMargin}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={12} />
                      <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar
                        isAnimationActive={anim}
                        dataKey="value"
                        fill={TURQ}
                        radius={[6, 6, 0, 0]}
                      >
                        {valueLabels("top")}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              {/* Named people: on screen only. The PDF report is aggregate (no personal data). */}
              {!v.report && (
                <Card className="p-5 lg:col-span-3">
                  <div className="flex items-center gap-2">
                    <Award className="h-4 w-4 text-primary" />
                    <h3 className="font-semibold">{t("analytics.composition.anniversaries")}</h3>
                    <InfoHint
                      title={t("analytics.composition.anniversaries")}
                      textKeys={[infoKey("anniversaries")]}
                    />
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-stat-grid>
                    {upcomingAnniversaries.map((p) => (
                      <div key={p.name} className="rounded-lg border border-border bg-card p-4">
                        <p className="text-sm font-medium">{p.name}</p>
                        <p className="text-xs text-muted-foreground">{p.area}</p>
                        <div className="mt-2 flex items-center justify-between">
                          <span className="text-xs text-muted-foreground">{p.date}</span>
                          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                            {t("analytics.composition.years", { count: p.years })}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          </section>
        )}

        {/* 5. Onboarding */}
        {show("onboarding") && (
          <section className="space-y-3">
            <SectionTitle id="onboarding">{t("analytics.onboarding.title")}</SectionTitle>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-stat-grid>
              {onbKpis.map((k, i) => (
                <Card key={k.label} className="p-4">
                  <div className="flex items-center gap-1">
                    <p className="text-xs text-muted-foreground">{k.label}</p>
                    <InfoHint title={k.label} textKeys={[infoKey(ONB_KPI_INFO[i])]} />
                  </div>
                  <p className="mt-1 text-xl font-bold tracking-tight">{k.value}</p>
                </Card>
              ))}
            </div>
            <ChartCard
              title={t("analytics.onboarding.funnel")}
              subtitle={t("analytics.onboarding.funnelSubtitle")}
              data={onbFunnel}
              filename="embudo-onboarding"
              info={info("funnel")}
              image={false}
            >
              <OnboardingFunnel data={onbFunnel} />
            </ChartCard>
          </section>
        )}

        {/* Climate vs. turnover */}
        {show("climateTurnover") && cvt.points.length > 2 && (
          <section className="space-y-3">
            <SectionTitle id="climateTurnover">{t("analytics.climateTurnover.title")}</SectionTitle>
            <ChartCard
              title={t("analytics.climateTurnover.question")}
              subtitle={t("analytics.climateTurnover.subtitle", {
                survey: climateSummary?.name ?? "",
              })}
              data={cvt.points}
              filename="clima-vs-rotacion"
              info={info("climateTurnover")}
            >
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 16, right: 24, bottom: 8, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis
                      type="number"
                      dataKey="fav"
                      name={t("analytics.climateTurnover.fav")}
                      unit="%"
                      domain={["dataMin - 5", "dataMax + 5"]}
                      stroke="var(--muted-foreground)"
                      fontSize={12}
                    />
                    <YAxis
                      type="number"
                      dataKey="turnover"
                      name={t("analytics.climateTurnover.turnover12")}
                      unit="%"
                      stroke="var(--muted-foreground)"
                      fontSize={12}
                    />
                    <Tooltip contentStyle={tooltipStyle} cursor={{ strokeDasharray: "3 3" }} />
                    <Scatter isAnimationActive={anim} data={cvt.points} fill={VIOLET}>
                      <LabelList
                        dataKey="area"
                        position="top"
                        fontSize={11}
                        fill="var(--foreground)"
                      />
                    </Scatter>
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-3 text-sm">
                {cvt.r === null
                  ? t("analytics.climateTurnover.notEnough")
                  : cvt.r <= -0.3
                    ? t("analytics.climateTurnover.negative", { r: fmtCorrelation(cvt.r) })
                    : cvt.r >= 0.3
                      ? t("analytics.climateTurnover.positive", { r: fmtCorrelation(cvt.r) })
                      : t("analytics.climateTurnover.weak", { r: fmtCorrelation(cvt.r) })}
              </p>
            </ChartCard>
          </section>
        )}

        {/* 6. Climate and experience */}
        {show("climate") && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <SectionTitle id="climate">{t("analytics.climate.title")}</SectionTitle>
              {climateOk && (
                <Link
                  to="/dashboard/surveys"
                  className="rounded-full border border-ciruela/30 px-2.5 py-0.5 text-xs font-medium hover:bg-celeste/30"
                >
                  {t("analytics.climate.source", {
                    survey: climateOk.campaign.name,
                    responses: climateOk.summary.responses,
                  })}
                </Link>
              )}
            </div>
            {!climateOk ? (
              <Card className="p-5 text-sm text-muted-foreground">
                {!canSeeClimate
                  ? t("analytics.climateLive.forbidden")
                  : climateQuery.isPending
                    ? t("analytics.climateLive.loading")
                    : climateQuery.isError
                      ? t("analytics.climateLive.error")
                      : t("analytics.climateLive.noData")}
              </Card>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-stat-grid>
                  {[
                    climateParticipation !== null && climateCampaign
                      ? {
                          info: "climateParticipation" as const,
                          label: t("analytics.climate.participation"),
                          value: `${climateParticipation}%`,
                          hint: t("analytics.climate.participationHint", {
                            responses: climateOk.summary.responses,
                            invited: climateCampaign.invitedCount,
                          }),
                        }
                      : {
                          info: "climateResponses" as const,
                          label: t("analytics.climateLive.responses"),
                          value: String(climateOk.summary.responses),
                          hint: t("analytics.climateLive.responsesHint"),
                        },
                    {
                      info: "climateFav" as const,
                      label: t("analytics.climate.overallFav"),
                      value: `${climateOk.summary.favorability}%`,
                      hint: t("analytics.climateLive.favHint"),
                    },
                    {
                      info: "climateEnps" as const,
                      label: t("analytics.climate.enps"),
                      value: climateOk.summary.enps !== null ? signed(climateOk.summary.enps) : "—",
                      hint:
                        climateOk.summary.enps !== null
                          ? t("analytics.climateLive.enpsHint")
                          : t("analytics.climateLive.enpsMissing"),
                    },
                  ].map((k) => (
                    <Card key={k.label} className="p-5">
                      <div className="flex items-center gap-1">
                        <p className="text-xs text-muted-foreground">{k.label}</p>
                        <InfoHint title={k.label} textKeys={[infoKey(k.info)]} />
                      </div>
                      <p className="mt-1 text-2xl font-bold tracking-tight">{k.value}</p>
                      <p className="mt-2 text-xs text-muted-foreground">{k.hint}</p>
                    </Card>
                  ))}
                </div>
                {climateOk.summary.hiddenGroups > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {t("analytics.climateLive.hiddenGroups", {
                      count: climateOk.summary.hiddenGroups,
                    })}
                  </p>
                )}

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
                  <ChartCard
                    title={t("analytics.climate.favByArea")}
                    subtitle={t("analytics.climate.favByAreaSubtitle")}
                    data={favByArea}
                    filename="favorabilidad-area"
                    info={info("favByArea")}
                  >
                    <div className="h-72">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={favByArea} margin={chartMargin} layout="vertical">
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                          <XAxis
                            type="number"
                            stroke="var(--muted-foreground)"
                            fontSize={12}
                            domain={[0, 100]}
                            unit="%"
                          />
                          <YAxis
                            dataKey="area"
                            type="category"
                            stroke="var(--muted-foreground)"
                            fontSize={11}
                            width={100}
                          />
                          <Tooltip contentStyle={tooltipStyle} />
                          <Bar
                            isAnimationActive={anim}
                            dataKey="value"
                            fill={VIOLET}
                            radius={[0, 6, 6, 0]}
                          >
                            {valueLabels("right", "%")}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </ChartCard>

                  <ChartCard
                    title={t("analytics.climate.favByDimension")}
                    subtitle={climateOk.campaign.name}
                    data={dimensions}
                    filename="dimensiones"
                    info={info("favByDimension")}
                    className="lg:col-span-2"
                  >
                    <div className="h-72">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={dimensions} margin={chartMargin}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                          <XAxis
                            dataKey="dim"
                            stroke="var(--muted-foreground)"
                            fontSize={11}
                            interval={0}
                            angle={-20}
                            textAnchor="end"
                            height={60}
                          />
                          <YAxis
                            stroke="var(--muted-foreground)"
                            fontSize={12}
                            domain={[0, 100]}
                            unit="%"
                          />
                          <Tooltip contentStyle={tooltipStyle} />
                          <Bar
                            isAnimationActive={anim}
                            dataKey="value"
                            name={t("analytics.climate.favorable")}
                            radius={[6, 6, 0, 0]}
                          >
                            {valueLabels("top", "%")}
                            {dimensions.map((d) => (
                              <Cell
                                key={d.key}
                                fill={d.value >= 75 ? VIOLET : d.value >= 60 ? VIOLET_SOFT : ROSE}
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </ChartCard>

                  <Card className="p-5 lg:col-span-2">
                    <div className="flex items-center gap-1">
                      <h3 className="font-semibold">{t("analytics.climate.heatmapTitle")}</h3>
                      <InfoHint
                        title={t("analytics.climate.heatmapTitle")}
                        textKeys={[infoKey("heatmap")]}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {t("analytics.climate.heatmapLegend")}
                    </p>
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-muted-foreground">
                            <th className="py-2 pr-3 font-medium">{t("analytics.climate.area")}</th>
                            {heatmapDims.map((d) => (
                              <th key={d.key} className="py-2 px-2 font-medium">
                                {d.dim}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {heatmap.map((row) => (
                            <tr key={row.area} className="border-t border-border">
                              <td className="py-2 pr-3 font-medium">{row.area}</td>
                              {row.scores.map((s, i) => (
                                <td key={i} className="py-2 px-2">
                                  <div
                                    className={cn(
                                      "flex h-9 items-center justify-center rounded-md font-semibold",
                                      heatClass(s),
                                    )}
                                  >
                                    {s === null ? "—" : `${s}%`}
                                  </div>
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                </div>
              </>
            )}
          </section>
        )}
      </>
    );
  };

  return (
    <div className="space-y-10">
      {/* Title + period */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle>{t("analytics.pageTitle")}</PageTitle>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-end">
          <div className="min-w-0">
            <PeriodFilter value={period} today={today} onApply={setPeriod} />
          </div>
          <Button
            onClick={() => setDownloadOpen(true)}
            variant="outline"
            className="gap-2"
            disabled={stale}
          >
            <Download className="h-4 w-4" /> {t("analytics.filters.downloadSummary")}
          </Button>
        </div>
      </div>

      {/* Generic filters */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground">{t("analytics.filters.month")}</Label>
          <Select
            value={selects.month ?? ""}
            onValueChange={(v) => pickMonthYear(selects.year, v as MonthValue)}
          >
            <SelectTrigger className="w-[150px]" aria-label={t("analytics.filters.month")}>
              <SelectValue placeholder={t("analytics.filters.custom")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("analytics.filters.all")}</SelectItem>
              {MONTH_LONG_KEYS.map((m, i) => (
                <SelectItem
                  key={m}
                  value={String(i + 1)}
                  // A month that has not begun in the shown year has no data yet.
                  disabled={
                    `${selects.year ?? to.slice(0, 4)}-${String(i + 1).padStart(2, "0")}-01` > today
                  }
                >
                  {t(m)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground">{t("analytics.filters.year")}</Label>
          <Select value={selects.year ?? ""} onValueChange={(v) => pickMonthYear(v, selects.month)}>
            <SelectTrigger className="w-[120px]" aria-label={t("analytics.filters.year")}>
              <SelectValue placeholder={t("analytics.filters.customYear")} />
            </SelectTrigger>
            <SelectContent>
              {yearOptions.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground">{t("analytics.filters.area")}</Label>
          <Select value={area} onValueChange={setArea}>
            <SelectTrigger className="w-[180px]" aria-label={t("analytics.filters.area")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("analytics.filters.allAreas")}</SelectItem>
              {a.areas.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex h-10 items-center gap-2 self-end sm:ml-auto">
          <Switch
            id="analytics-show-values"
            checked={showValues}
            onCheckedChange={setShowValues}
            aria-describedby="analytics-show-values-hint"
          />
          <Label htmlFor="analytics-show-values" className="cursor-pointer text-sm">
            {t("analytics.filters.showValues")}
          </Label>
          <span id="analytics-show-values-hint" className="sr-only">
            {t("analytics.filters.showValuesHint")}
          </span>
        </div>
      </div>

      {/* Section chips */}
      <div className="flex flex-wrap gap-2">
        {SECTIONS.map((s) => {
          const active = section === s.id;
          return (
            <button
              key={s.id}
              onClick={() => setSection(s.id)}
              aria-pressed={active}
              className={cn(
                "rounded-full border px-4 py-1.5 text-sm font-medium transition-all",
                active
                  ? "border-transparent text-white shadow-sm"
                  : "border-border bg-card text-foreground/70 hover:border-primary/40 hover:text-foreground",
              )}
              style={active ? { background: VIOLET } : undefined}
            >
              {t(s.labelKey)}
            </button>
          );
        })}
      </div>

      <div aria-busy={stale} className={cn("space-y-10 transition-opacity", stale && "opacity-60")}>
        {renderSections({ section, report: false })}
      </div>

      <GoalsDialog
        open={canEdit && goalsOpen && goalsReady}
        onOpenChange={setGoalsOpen}
        goals={goals}
        onSave={saveGoals}
        saving={setGoalsMutation.isPending}
      />
      <DownloadDialog
        open={downloadOpen}
        onOpenChange={setDownloadOpen}
        data={a}
        period={{ from: raw.from, to: raw.to, area }}
        section={section}
        onPrint={(scope) => setReport(scope)}
      />
      {report && (
        <AnalyticsReport onDone={() => setReport(null)}>
          <ReportHeader
            company={companyName}
            period={{ from: raw.from, to: raw.to }}
            area={area}
            scope={report}
            showValues={showValues}
          />
          {renderSections({ section: report.section, report: true })}
        </AnalyticsReport>
      )}
    </div>
  );
}

type SectionId = (typeof SECTIONS)[number]["id"];
/** What the PDF report includes: the whole dashboard or one tab. */
type ReportScope = { section: SectionId };

/** Header of the PDF report: no app chrome, only what the reader needs to place the numbers. */
function ReportHeader({
  company,
  period,
  area,
  scope,
  showValues,
}: {
  company: string;
  period: PeriodRange;
  area: string;
  scope: ReportScope;
  showValues: boolean;
}) {
  const { t, lang } = useT();
  const locale = analyticsLocale(lang);
  const fmtDay = (d: string) => formatDay(d, locale);
  const sectionLabel = SECTIONS.find((s) => s.id === scope.section)?.labelKey;
  const rows: [string, string][] = [
    [t("analytics.report.company"), company],
    [t("analytics.report.period"), `${fmtDay(period.from)} – ${fmtDay(period.to)}`],
    [t("analytics.report.area"), area === "all" ? t("analytics.filters.allAreas") : area],
    [
      t("analytics.report.content"),
      scope.section === "all"
        ? t("analytics.download.contentAll")
        : sectionLabel
          ? t(sectionLabel)
          : "",
    ],
  ];
  return (
    <header className="mb-8 border-b-2 border-ciruela pb-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
        HUMA
      </p>
      <h1 className="mt-1 font-display text-3xl font-extrabold leading-tight">
        {t("analytics.report.title")}
      </h1>
      {/* data-report-meta: keeps label | value columns (the report CSS sets stat grids to 2). */}
      <dl
        className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm"
        data-stat-grid
        data-report-meta
      >
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">
        {t("analytics.report.generated", {
          date: new Date().toLocaleDateString(locale, {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
          }),
        })}
        {showValues ? ` · ${t("analytics.report.valuesOn")}` : ""}
      </p>
    </header>
  );
}

/**
 * Renders the report in its own node of <body>, off screen and at paper width (so every chart
 * measures itself for the page), then prints it alone: the print CSS (styles.css,
 * `body[data-analytics-report]`) hides everything else of the app. The light theme is forced
 * while printing. `onDone` runs after the print dialog closes.
 */
function AnalyticsReport({ children, onDone }: { children: ReactNode; onDone: () => void }) {
  const [host] = useState(() => {
    const el = document.createElement("div");
    el.className = "analytics-report-root";
    el.setAttribute("aria-hidden", "true");
    return el;
  });
  useEffect(() => {
    document.body.appendChild(host);
    const html = document.documentElement;
    let removedDark = false;
    let frame = 0;
    const done = () => onDone();
    // ResponsiveContainer measures on the next frames; charts render without animation.
    const timer = window.setTimeout(() => {
      frame = window.requestAnimationFrame(() => {
        if (html.classList.contains("dark")) {
          html.classList.remove("dark");
          removedDark = true;
        }
        document.body.dataset.analyticsReport = "true";
        window.addEventListener("afterprint", done, { once: true });
        window.print();
      });
    }, 700);
    return () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
      window.removeEventListener("afterprint", done);
      delete document.body.dataset.analyticsReport;
      if (removedDark) html.classList.add("dark");
      host.remove();
    };
    // Mounted once per report.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return createPortal(<div className="analytics-report">{children}</div>, host);
}

// ---------- Download dialog ----------
function DownloadDialog({
  open,
  onOpenChange,
  data,
  period,
  section,
  onPrint,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  data: AnalyticsModel;
  period: { from: string; to: string; area: string };
  /** Tab on screen: the PDF can include only it. */
  section: SectionId;
  onPrint: (scope: ReportScope) => void;
}) {
  const { t, lang } = useT();
  const [fmtType, setFmtType] = useState<"pdf" | "csv">("pdf");
  const [scope, setScope] = useState<"all" | "tab">("all");
  const tabLabel = t(SECTIONS.find((s) => s.id === section)?.labelKey ?? "analytics.sections.all");
  const fmt = (d: string) => formatDay(d, analyticsLocale(lang));

  const downloadCsv = () => {
    const rows: (string | number)[][] = [
      [t("analytics.download.csv.heading")],
      [t("analytics.download.csv.period"), `${fmt(period.from)} – ${fmt(period.to)}`],
      [
        t("analytics.download.csv.area"),
        period.area === "all" ? t("analytics.download.csv.all") : period.area,
      ],
      [],
      [
        t("analytics.download.csv.indicator"),
        t("analytics.download.csv.value"),
        t("analytics.download.csv.deltaPrev"),
        t("analytics.download.csv.deltaYear"),
      ],
      ...data.kpis.map((k) => [
        k.label,
        k.value,
        `${k.monthly}${DELTA_UNIT[k.key]}`,
        `${k.yearly}${DELTA_UNIT[k.key]}`,
      ]),
      [],
      [
        t("analytics.download.csv.monthly", { year: data.year }),
        t("analytics.download.csv.hires"),
        t("analytics.download.csv.exits"),
        t("analytics.download.csv.endOfMonth"),
        t("analytics.download.csv.hiresPrev"),
        t("analytics.download.csv.exitsPrev"),
      ],
      ...data.monthly.map((m) => [m.month, m.hires, m.exits, m.payroll, m.hiresPrev, m.exitsPrev]),
      [],
      [
        t("analytics.download.csv.exitsByArea"),
        t("analytics.download.csv.exits"),
        t("analytics.download.csv.annualizedPct"),
      ],
      ...data.exitsByAreaDetail.map((x) => [x.area, x.exits, x.rate]),
      [],
      [t("analytics.download.csv.reasons"), t("analytics.download.csv.count")],
      ...data.exitReasons.map((x) => [x.name, x.value]),
      [],
      [t("analytics.download.csv.byArea"), t("analytics.download.csv.people")],
      ...data.byArea.map((x) => [x.name, x.value]),
      [],
      [t("analytics.download.csv.insights")],
      ...data.smartInsights.map((insight) => [insight]),
    ];
    const csv = toCsv(rows);
    downloadBlob(
      new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
      `huma-analytics-${period.from}-a-${period.to}.csv`,
    );
    toast.success(t("analytics.download.csvDone"));
  };
  const printPdf = () => {
    onOpenChange(false);
    // A clean report (no sidebar, header or buttons); the browser saves it as PDF.
    toast.info(t("analytics.download.printHint"));
    onPrint({ section: scope === "tab" && section !== "all" ? section : "all" });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("analytics.download.title")}</DialogTitle>
          <DialogDescription>
            {t("analytics.download.description", {
              from: fmt(period.from),
              to: fmt(period.to),
              area: period.area === "all" ? t("analytics.download.allAreas") : period.area,
            })}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label className="text-xs">{t("analytics.download.format")}</Label>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: "pdf", label: "PDF", hint: t("analytics.download.pdfHint") },
                {
                  id: "csv",
                  label: t("analytics.download.csvLabel"),
                  hint: t("analytics.download.csvHint"),
                },
              ] as const
            ).map((o) => {
              const active = fmtType === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setFmtType(o.id)}
                  className={cn(
                    "rounded-lg border px-3 py-2 text-left text-sm transition-all",
                    active
                      ? "border-transparent bg-ciruela text-crema"
                      : "border-border hover:border-primary/40",
                  )}
                >
                  <span className="font-semibold">{o.label}</span>
                  <span
                    className={cn(
                      "block text-xs",
                      active ? "text-crema/80" : "text-muted-foreground",
                    )}
                  >
                    {o.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        {fmtType === "pdf" && section !== "all" && (
          <fieldset className="space-y-1.5">
            <legend className="mb-1.5 text-xs font-medium">
              {t("analytics.download.content")}
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: "all", label: t("analytics.download.contentAll") },
                  { id: "tab", label: t("analytics.download.contentTab", { tab: tabLabel }) },
                ] as const
              ).map((o) => (
                <label
                  key={o.id}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm",
                    scope === o.id ? "border-ciruela bg-ciruela/5" : "border-border",
                  )}
                >
                  <input
                    type="radio"
                    name="analytics-pdf-scope"
                    value={o.id}
                    checked={scope === o.id}
                    onChange={() => setScope(o.id)}
                    className="accent-[var(--primary)]"
                  />
                  {o.label}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            onClick={() => (fmtType === "csv" ? downloadCsv() : printPdf())}
            className="gap-2"
          >
            <Download className="h-4 w-4" /> {t("analytics.download.download")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Goals ----------
/** Every goal and the cost per exit of the organization (`analytics_goals`, OPS-12). */
const GOAL_FIELDS: { key: keyof Goals; label: string; hint: string }[] = [
  {
    key: "turnover",
    label: "analytics.goalsDialog.turnover",
    hint: "analytics.goalsDialog.turnoverHint",
  },
  { key: "early", label: "analytics.goalsDialog.early", hint: "analytics.goalsDialog.earlyHint" },
  { key: "onb", label: "analytics.goalsDialog.onb", hint: "analytics.goalsDialog.onbHint" },
  { key: "fav", label: "analytics.goalsDialog.fav", hint: "analytics.goalsDialog.favHint" },
  { key: "enps", label: "analytics.goalsDialog.enps", hint: "analytics.goalsDialog.enpsHint" },
  {
    key: "costPerExit",
    label: "analytics.goalsDialog.cost",
    hint: "analytics.goalsDialog.costHint",
  },
];

/** Validated again by the server function and `set_analytics_goals`. */
function GoalsDialog({
  open,
  onOpenChange,
  goals,
  onSave,
  saving,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  goals: Goals;
  onSave: (g: Goals) => void;
  saving: boolean;
}) {
  const { t } = useT();
  const [draft, setDraft] = useState<GoalsDraft>(() => goalsDraftOf(goals));
  // The goals the draft started from: new stored values replace an untouched draft only.
  const [seed, setSeed] = useState<Goals>(goals);
  const goalsKey = JSON.stringify(goals);
  useEffect(() => {
    if (open) {
      setDraft(goalsDraftOf(goals));
      setSeed(goals);
    }
    // Only when it opens; changes while open go through reseedGoalsDraft below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const next = reseedGoalsDraft(draft, seed, goals);
    if (next.draft !== draft) {
      setDraft(next.draft);
      setSeed(next.seed);
    }
    // Only when the stored goals change (by value), not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goalsKey]);
  const parsed = parseGoalsDraft(draft);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("analytics.goalsDialog.title")}</DialogTitle>
          <DialogDescription>{t("analytics.goalsDialog.description")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {GOAL_FIELDS.map((fl) => (
            <div key={fl.key} className="grid gap-1 sm:grid-cols-[1fr_120px] sm:items-center">
              <div>
                <Label htmlFor={`goal-${fl.key}`} className="text-sm">
                  {t(fl.label)}
                </Label>
                <p className="text-xs text-muted-foreground">{t(fl.hint)}</p>
              </div>
              <Input
                id={`goal-${fl.key}`}
                type="number"
                inputMode="numeric"
                step={fl.key === "costPerExit" ? 100 : 1}
                min={GOAL_RANGES[fl.key].min}
                max={GOAL_RANGES[fl.key].max}
                value={draft[fl.key]}
                onChange={(e) => setDraft({ ...draft, [fl.key]: e.target.value })}
              />
            </div>
          ))}
          {!parsed && (
            <p role="alert" className="text-xs text-destructive">
              {t("analytics.climateLive.goalsInvalid")}
            </p>
          )}
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="ghost" onClick={() => setDraft(goalsDraftOf(DEFAULT_GOALS))}>
            {t("analytics.goalsDialog.reset")}
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button disabled={!parsed || saving} onClick={() => parsed && onSave(parsed)}>
              {t("common.save")}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Goals card, alerts and turnover cost while the goals load or after they failed to load. */
function GoalsPending({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  const { t } = useT();
  return failed ? (
    <div role="alert" className="mt-4 space-y-2 text-sm">
      <p className="text-destructive">{t("analytics.goals.loadError")}</p>
      <Button size="sm" variant="outline" onClick={onRetry}>
        {t("analytics.goals.retry")}
      </Button>
    </div>
  ) : (
    <div className="mt-4 space-y-2" aria-busy="true">
      <span className="sr-only">{t("analytics.goals.loading")}</span>
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  );
}
