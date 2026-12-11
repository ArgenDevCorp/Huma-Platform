import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  LaunchSurveyDialog,
  SurveyTemplateDialog,
  type LaunchRequest,
} from "@/components/survey-dialogs";
import { SurveyReport } from "@/components/survey-report";
import { useActiveOrg, useModuleAccess, useOrgToday } from "@/lib/people/hooks";
import { clearLegacySurveyStorage } from "@/lib/legacy-storage";
import {
  useArchivedSurveyTemplates,
  useSurveyCampaignMutations,
  useSurveyCampaigns,
  useSurveyTemplateMutations,
  useSurveyTemplates,
} from "@/lib/surveys/hooks";
import { CATEGORY_KEYS, categoryLabelKey } from "@/lib/surveys/dimensions";
import {
  surveyErrorCode,
  type CategoryKey,
  type SurveyCampaignItem,
  type SurveyQuestion,
  type SurveyTemplateItem,
  archivedCopyOf,
} from "@/lib/surveys/types";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ModuleSettingsButton } from "@/components/settings/module-settings-button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  ChevronDown,
  ChevronUp,
  Eye,
  Sparkles,
  BarChart3,
  FileText,
  TrendingUp,
  Pencil,
  Archive,
  ArchiveRestore,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { translate, useT, type TranslateVars } from "@/lib/i18n";

export const Route = createFileRoute("/dashboard/surveys")({
  head: () => humaHead(translate("surveys.meta.title"), translate("surveys.meta.description")),
  component: Surveys,
  pendingComponent: () => <PeopleNotice messageKey="people.loading" />,
  errorComponent: () => <PeopleNotice messageKey="people.errors.failed" />,
});

/** Page title plus a single message (loading, error or no access). */
function PeopleNotice({ messageKey, vars }: { messageKey: string; vars?: TranslateVars }) {
  const { t: tr } = useT();
  return (
    <div className="space-y-6">
      <PageTitle>{tr("surveys.pageTitle")}</PageTitle>
      <Card className="p-6 text-center text-sm text-muted-foreground">{tr(messageKey, vars)}</Card>
    </div>
  );
}

const fmtDate = (iso: string, lang: string) =>
  new Date(iso).toLocaleDateString(lang === "en" ? "en-US" : "es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

const errorText = (e: unknown) => translate(`surveyReport.screen.errors.${surveyErrorCode(e)}`);

type Confirm =
  | { kind: "archive"; template: SurveyTemplateItem }
  | { kind: "close" | "cancel"; campaign: SurveyCampaignItem };

function CategoryAccordion({
  category,
  templates,
  open,
  onToggle,
  onView,
  onEdit,
  onUse,
  onArchive,
  canEdit,
}: {
  category: CategoryKey;
  templates: SurveyTemplateItem[];
  open: boolean;
  onToggle: () => void;
  onView: (t: SurveyTemplateItem) => void;
  onEdit: (t: SurveyTemplateItem) => void;
  onUse: (t: SurveyTemplateItem) => void;
  onArchive: (t: SurveyTemplateItem) => void;
  /** View-only users can open templates but not edit or launch them. */
  canEdit: boolean;
}) {
  const { t: tr } = useT();
  return (
    <Card className="overflow-hidden p-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-muted/40"
      >
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-celeste text-ciruela">
            <FileText className="h-4 w-4" />
          </div>
          <div>
            <p className="text-base font-semibold">{tr(categoryLabelKey(category))}</p>
            <p className="text-xs text-muted-foreground">
              {tr("surveys.templatesAvailable", { count: String(templates.length) })}
            </p>
          </div>
        </div>
        {open ? (
          <ChevronUp className="h-5 w-5 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-5 w-5 text-muted-foreground" />
        )}
      </button>
      {open && (
        <ul className="divide-y divide-border border-t border-border">
          {templates.length === 0 && (
            <li className="px-5 py-3 text-sm text-muted-foreground">
              {tr("surveyReport.screen.templates.empty")}
            </li>
          )}
          {templates.map((t) => (
            <li
              key={t.id ?? `huma:${t.humaKey}`}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium">{t.name}</p>
                  <Badge variant="outline" className="text-[10px]">
                    {t.source === "custom"
                      ? tr("surveyReport.screen.templates.customBadge")
                      : t.id
                        ? tr("surveyReport.screen.templates.copyBadge")
                        : tr("surveyReport.screen.templates.humaBadge")}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t.description}
                  {t.description ? " · " : ""}
                  {tr("surveys.questionsCount", { count: String(t.questions.length) })}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => onView(t)}>
                  <Eye className="h-3.5 w-3.5" /> {tr("surveys.actions.view")}
                </Button>
                {canEdit && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      onClick={() => onEdit(t)}
                    >
                      <Pencil className="h-3.5 w-3.5" /> {tr("surveys.actions.edit")}
                    </Button>
                    {t.id && t.categoryKey !== "lifecycle" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="gap-1.5"
                        onClick={() => onArchive(t)}
                      >
                        <Archive className="h-3.5 w-3.5" />{" "}
                        {tr("surveyReport.screen.templates.archive")}
                      </Button>
                    )}
                    {t.categoryKey !== "lifecycle" && (
                      <Button size="sm" className="gap-1.5" onClick={() => onUse(t)}>
                        <Sparkles className="h-3.5 w-3.5" /> {tr("surveys.actions.use")}
                      </Button>
                    )}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/**
 * OPS-06: archived company templates, folded by default, with "Restaurar" (surveys:edit; the
 * server checks again). Loaded only when opened.
 */
function ArchivedTemplates() {
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  const archived = useArchivedSurveyTemplates(open);
  const { restore } = useSurveyTemplateMutations();
  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
      >
        <span className="flex items-center gap-2 text-sm font-semibold">
          <Archive className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          {t("surveyReport.screen.templates.archivedTitle")}
        </span>
        {open ? (
          <ChevronUp className="h-4 w-4" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
      {open && (
        <div className="border-t px-5 py-4">
          {archived.isPending ? (
            <p className="text-sm text-muted-foreground">{t("surveyReport.screen.loading")}</p>
          ) : archived.isError ? (
            <p className="text-sm text-destructive">{t("surveyReport.screen.loadFailed")}</p>
          ) : archived.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("surveyReport.screen.templates.archivedEmpty")}
            </p>
          ) : (
            <ul className="divide-y">
              {archived.data.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium [overflow-wrap:anywhere]">{a.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {t(categoryLabelKey(a.categoryKey))} ·{" "}
                      {t("surveyReport.screen.templates.archivedOn", {
                        date: fmtDate(a.archivedAt, lang),
                      })}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    disabled={restore.isPending}
                    onClick={() =>
                      restore.mutate(a.id, {
                        onSuccess: () =>
                          toast.success(
                            t("surveyReport.screen.templates.restored", { name: a.name }),
                          ),
                        onError: (e) => toast.error(errorText(e)),
                      })
                    }
                  >
                    <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("surveyReport.screen.templates.restore")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

function CampaignRow({
  campaign: c,
  canEdit,
  open,
  onToggle,
  onClose,
  onCancel,
}: {
  campaign: SurveyCampaignItem;
  canEdit: boolean;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onCancel: () => void;
}) {
  const { t: tr, lang } = useT();
  const isLifecycle = c.kind !== "one_off";
  const scheduled = c.status === "open" && Date.parse(c.opensAt) > Date.now();
  // `rate` is a fraction (0..1) from `survey_participation`.
  const p = c.participation;
  const hasReport = c.status === "closed" || (isLifecycle && c.status !== "cancelled");
  const statusLabel =
    c.status === "open"
      ? scheduled
        ? tr("surveyReport.screen.campaigns.scheduled")
        : tr("surveyReport.screen.campaigns.statusOpen")
      : c.status === "closed"
        ? tr("surveyReport.screen.campaigns.statusClosed")
        : tr("surveyReport.screen.campaigns.statusCancelled");
  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold">{c.name}</p>
            <Badge
              className={cn(
                c.status === "open" && "bg-lima text-ciruela hover:bg-lima",
                c.status === "cancelled" && "bg-muted text-muted-foreground hover:bg-muted",
              )}
              variant={c.status === "closed" ? "secondary" : "default"}
            >
              {statusLabel}
            </Badge>
            <Badge variant="outline">{tr(categoryLabelKey(c.categoryKey))}</Badge>
            {c.identityMode === "identified" && (
              <Badge variant="outline">{tr("surveyReport.screen.identity.badge")}</Badge>
            )}
            {isLifecycle && (
              <Badge variant="outline">
                {c.kind === "lifecycle_onboarding"
                  ? tr("surveyReport.screen.campaigns.lifecycleOnboarding")
                  : tr("surveyReport.screen.campaigns.lifecycleExit")}
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {isLifecycle
              ? tr("surveyReport.screen.campaigns.lifecycleSummary", {
                  invited: c.invitedCount,
                  opens: fmtDate(c.opensAt, lang),
                })
              : c.status === "open"
                ? tr("surveyReport.screen.campaigns.openSummary", {
                    invited: c.invitedCount,
                    opens: fmtDate(c.opensAt, lang),
                    closes: c.closesAt ? fmtDate(c.closesAt, lang) : "—",
                  })
                : tr("surveyReport.screen.campaigns.closedSummary", {
                    invited: c.invitedCount,
                    date: fmtDate(c.closedAt ?? c.closesAt ?? c.createdAt, lang),
                  })}
            {c.excludedNoEmail > 0 &&
              ` · ${tr("surveyReport.screen.campaigns.noEmail", { count: c.excludedNoEmail })}`}
          </p>
          {c.status === "open" && p && (
            <>
              <p className="mt-1 text-xs">
                {p.responded === null
                  ? tr("surveyReport.screen.campaigns.respondedFew", { min: c.minGroup })
                  : tr("surveyReport.screen.campaigns.responded", {
                      responded: p.responded,
                      invited: p.invited,
                      rate: Math.round((p.rate ?? 0) * 100),
                    })}
              </p>
              {p.responded !== null && (
                <div className="mt-2 h-1.5 max-w-sm overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-ciruela"
                    style={{
                      width: `${Math.min(100, Math.max(0, Math.round((p.rate ?? 0) * 100)))}%`,
                    }}
                  />
                </div>
              )}
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && c.status === "open" && !isLifecycle && (
            <>
              <Button size="sm" variant="outline" onClick={onClose}>
                {tr("surveyReport.screen.campaigns.close")}
              </Button>
              <Button size="sm" variant="ghost" className="text-destructive" onClick={onCancel}>
                {tr("surveyReport.screen.campaigns.cancel")}
              </Button>
            </>
          )}
          {hasReport && (
            <Button size="sm" className="gap-1.5" onClick={onToggle} aria-expanded={open}>
              <BarChart3 className="h-3.5 w-3.5" />{" "}
              {open
                ? tr("surveyReport.screen.campaigns.hideResults")
                : tr("surveyReport.screen.campaigns.viewResults")}
            </Button>
          )}
        </div>
      </div>
      {open && hasReport && (
        <div className="border-t border-border bg-background/60 p-4">
          <SurveyReport campaign={c} />
        </div>
      )}
    </Card>
  );
}

function Surveys() {
  const { t: tr, lang } = useT();
  const access = useModuleAccess().surveys;
  const canEdit = access === "edit";
  const enabled = access !== "none";
  const today = useOrgToday();
  const { timezone } = useActiveOrg();
  useEffect(() => clearLegacySurveyStorage(), []);

  const templatesQ = useSurveyTemplates(enabled);
  const campaignsQ = useSurveyCampaigns(enabled);
  const tplMut = useSurveyTemplateMutations();
  const campMut = useSurveyCampaignMutations();

  const [tab, setTab] = useState<"templates" | "results">("templates");
  const [openCat, setOpenCat] = useState<string>(CATEGORY_KEYS[0]);
  const [dialog, setDialog] = useState<{
    mode: "view" | "edit" | "create";
    template?: SurveyTemplateItem;
    categoryKey?: CategoryKey;
  } | null>(null);
  const [launching, setLaunching] = useState<SurveyTemplateItem | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  // Catalog entry with an archived company copy: which version to keep before editing or using it.
  const [archivedChoice, setArchivedChoice] = useState<{
    template: SurveyTemplateItem;
    then: "edit" | "use";
  } | null>(null);
  const [analyzed, setAnalyzed] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [fYear, setFYear] = useState("all");
  const [fType, setFType] = useState("all");

  const templates = useMemo(() => templatesQ.data ?? [], [templatesQ.data]);
  const byCategory = useMemo(() => {
    const map = new Map<CategoryKey, SurveyTemplateItem[]>();
    for (const c of CATEGORY_KEYS) map.set(c, []);
    for (const t of templates) map.get(t.categoryKey)?.push(t);
    return map;
  }, [templates]);
  const categories = CATEGORY_KEYS.filter(
    (c) => c !== "lifecycle" || (byCategory.get(c)?.length ?? 0) > 0,
  );

  const campaigns = useMemo(() => campaignsQ.data ?? [], [campaignsQ.data]);
  const years = useMemo(
    () =>
      Array.from(new Set(campaigns.map((c) => c.createdAt.slice(0, 4))))
        .sort()
        .reverse(),
    [campaigns],
  );
  const types = useMemo(
    () => Array.from(new Set(campaigns.map((c) => c.categoryKey))),
    [campaigns],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return campaigns.filter(
      (c) =>
        (fYear === "all" || c.createdAt.startsWith(fYear)) &&
        (fType === "all" || c.categoryKey === fType) &&
        (!q ||
          [c.name, translate(categoryLabelKey(c.categoryKey), undefined, lang)]
            .join(" ")
            .toLowerCase()
            .includes(q)),
    );
  }, [campaigns, fYear, fType, query, lang]);
  const open = filtered.filter((c) => c.status === "open");
  const finished = filtered.filter((c) => c.status !== "open");

  /** Company copy of a HUMA catalog template (needed to edit or launch it). */
  const ensureCopy = async (t: SurveyTemplateItem): Promise<string> => {
    if (t.id) return t.id;
    if (!t.humaKey) throw new Error("not_found");
    const r = await tplMut.copyHuma.mutateAsync(t.humaKey);
    return r.id;
  };

  const editOrUse = (t: SurveyTemplateItem, then: "edit" | "use") => {
    if (archivedCopyOf(t)) setArchivedChoice({ template: t, then });
    else if (then === "edit") setDialog({ mode: "edit", template: t });
    else setLaunching(t);
  };

  /** Restores the company's archived copy as it was, or replaces it with HUMA's version. */
  const resolveArchived = async (keep: "mine" | "huma") => {
    const c = archivedChoice;
    const archivedId = c ? archivedCopyOf(c.template) : null;
    setArchivedChoice(null);
    if (!c || !archivedId) return;
    try {
      if (keep === "mine") {
        await tplMut.restore.mutateAsync(archivedId);
      } else {
        // copyHuma restores the archived row as is; the upsert then applies HUMA's texts.
        const { id } = await tplMut.copyHuma.mutateAsync(c.template.humaKey ?? "");
        await tplMut.upsert.mutateAsync({
          id,
          payload: {
            name: c.template.name,
            description: c.template.description,
            categoryKey: c.template.categoryKey,
            questions: c.template.questions,
          },
        });
      }
      const fresh = (await templatesQ.refetch()).data?.find((x) => x.id === archivedId);
      if (!fresh) throw new Error("not_found");
      toast.success(
        keep === "mine"
          ? tr("surveyReport.screen.templates.restored", { name: fresh.name })
          : tr("surveyReport.screen.templates.usedHuma", { name: fresh.name }),
      );
      setOpenCat(fresh.categoryKey);
      if (c.then === "edit") setDialog({ mode: "edit", template: fresh });
      else setLaunching(fresh);
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  const saveTemplate = async (payload: {
    name: string;
    description: string | null;
    categoryKey: CategoryKey;
    questions: SurveyQuestion[];
  }) => {
    try {
      const current = dialog?.template;
      const id = current ? await ensureCopy(current) : null;
      await tplMut.upsert.mutateAsync({ id, payload });
      setOpenCat(payload.categoryKey);
      toast.success(
        dialog?.mode === "create"
          ? tr("surveyReport.screen.templates.created", { name: payload.name })
          : tr("surveyReport.screen.templates.saved"),
      );
      setDialog(null);
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  const launch = async (req: LaunchRequest) => {
    if (!launching || launching.categoryKey === "lifecycle") return;
    try {
      const templateId = await ensureCopy(launching);
      const r = await campMut.launch.mutateAsync({
        templateId,
        name: req.name,
        categoryKey: launching.categoryKey,
        questions: launching.questions,
        audience: req.audience,
        opensAt: req.opensAt,
        closesAt: req.closesAt,
        reminderOffsetsDays: req.reminderOffsetsDays,
        identityMode: req.identityMode,
        identityFields: req.identityFields,
      });
      setLaunching(null);
      setTab("results");
      toast.success(tr("surveyReport.screen.launch.launched", { count: r.invited }), {
        description: tr("surveyReport.screen.launch.launchedDescription", {
          date: fmtDate(req.closesAt, lang),
        }),
      });
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  const runConfirm = async () => {
    if (!confirm) return;
    const c = confirm;
    setConfirm(null);
    try {
      if (c.kind === "archive") {
        if (c.template.id) await tplMut.archive.mutateAsync(c.template.id);
        toast.success(tr("surveyReport.screen.templates.archived"));
      } else if (c.kind === "close") {
        await campMut.close.mutateAsync(c.campaign.id);
        setAnalyzed(c.campaign.id);
        toast.success(tr("surveyReport.screen.campaigns.closed"));
      } else {
        await campMut.cancel.mutateAsync(c.campaign.id);
        toast.success(tr("surveyReport.screen.campaigns.cancelled"));
      }
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  if (access === "none")
    return (
      <PeopleNotice messageKey="shell.noModuleAccess" vars={{ module: tr("shell.nav.surveys") }} />
    );

  const confirmText =
    confirm?.kind === "archive"
      ? {
          title: tr("surveyReport.screen.templates.archiveConfirmTitle", {
            name: confirm.template.name,
          }),
          body: tr("surveyReport.screen.templates.archiveConfirmBody"),
          action: tr("surveyReport.screen.templates.archive"),
        }
      : confirm?.kind === "close"
        ? {
            title: tr("surveyReport.screen.campaigns.closeConfirmTitle", {
              name: confirm.campaign.name,
            }),
            body: tr("surveyReport.screen.campaigns.closeConfirmBody"),
            action: tr("surveyReport.screen.campaigns.close"),
          }
        : confirm?.kind === "cancel"
          ? {
              title: tr("surveyReport.screen.campaigns.cancelConfirmTitle", {
                name: confirm.campaign.name,
              }),
              body: tr("surveyReport.screen.campaigns.cancelConfirmBody"),
              action: tr("surveyReport.screen.campaigns.cancel"),
            }
          : null;

  const renderCampaign = (c: SurveyCampaignItem) => (
    <CampaignRow
      key={c.id}
      campaign={c}
      canEdit={canEdit}
      open={analyzed === c.id}
      onToggle={() => setAnalyzed(analyzed === c.id ? null : c.id)}
      onClose={() => setConfirm({ kind: "close", campaign: c })}
      onCancel={() => setConfirm({ kind: "cancel", campaign: c })}
    />
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle>{tr("surveys.pageTitle")}</PageTitle>
        <div className="flex flex-wrap items-center gap-2">
          {/* OPS-11: the automatic surveys live in Ajustes → Encuestas (surveys:edit). */}
          <ModuleSettingsButton group="surveys" />
          {canEdit && (
            <Button
              className="gap-1.5"
              onClick={() =>
                setDialog({
                  mode: "create",
                  categoryKey:
                    openCat && openCat !== "lifecycle" ? (openCat as CategoryKey) : "pulse",
                })
              }
            >
              <Plus className="h-4 w-4" /> {tr("surveys.createSurvey")}
            </Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex rounded-2xl border border-border bg-card p-1.5 shadow-sm">
        {(
          [
            { key: "templates", labelKey: "surveys.tabs.templates", Icon: FileText },
            { key: "results", labelKey: "surveys.tabs.results", Icon: TrendingUp },
          ] as const
        ).map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              aria-pressed={active}
              className={cn(
                "inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-all",
                active
                  ? "bg-ciruela text-crema shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <t.Icon className="h-4 w-4" />
              {tr(t.labelKey)}
            </button>
          );
        })}
      </div>

      {tab === "templates" && (
        <div className="space-y-3">
          {templatesQ.isPending && (
            <Card className="p-6 text-center text-sm text-muted-foreground">
              {tr("surveyReport.screen.loading")}
            </Card>
          )}
          {templatesQ.isError && (
            <Card className="p-6 text-center text-sm text-destructive">
              {tr("surveyReport.screen.loadFailed")}
            </Card>
          )}
          {templatesQ.data &&
            categories.map((c) => (
              <CategoryAccordion
                key={c}
                category={c}
                templates={byCategory.get(c) ?? []}
                open={openCat === c}
                onToggle={() => setOpenCat(openCat === c ? "" : c)}
                onView={(t) => setDialog({ mode: "view", template: t })}
                onEdit={(t) => editOrUse(t, "edit")}
                onUse={(t) => editOrUse(t, "use")}
                onArchive={(t) => setConfirm({ kind: "archive", template: t })}
                canEdit={canEdit}
              />
            ))}
          {templatesQ.data && canEdit && <ArchivedTemplates />}
        </div>
      )}

      {tab === "results" && (
        <div className="space-y-4">
          <Card className="flex flex-wrap items-center gap-3 p-4">
            <Select value={fYear} onValueChange={setFYear}>
              <SelectTrigger className="w-[140px]" aria-label={tr("surveys.filters.year")}>
                <SelectValue placeholder={tr("surveys.filters.year")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tr("surveys.filters.allYears")}</SelectItem>
                {years.map((y) => (
                  <SelectItem key={y} value={y}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={fType} onValueChange={setFType}>
              <SelectTrigger className="w-[180px]" aria-label={tr("surveys.filters.type")}>
                <SelectValue placeholder={tr("surveys.filters.type")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tr("surveys.filters.allTypes")}</SelectItem>
                {types.map((t) => (
                  <SelectItem key={t} value={t}>
                    {tr(categoryLabelKey(t))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="relative min-w-[200px] flex-1">
              <Input
                placeholder={tr("surveys.filters.searchPlaceholder")}
                className="pl-3"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label={tr("surveys.filters.searchLabel")}
              />
            </div>
          </Card>

          {campaignsQ.isPending && (
            <Card className="p-6 text-center text-sm text-muted-foreground">
              {tr("surveyReport.screen.loading")}
            </Card>
          )}
          {campaignsQ.isError && (
            <Card className="p-6 text-center text-sm text-destructive">
              {tr("surveyReport.screen.loadFailed")}
            </Card>
          )}
          {campaignsQ.data && campaigns.length === 0 && (
            <Card className="p-6 text-center text-sm text-muted-foreground">
              {tr("surveyReport.screen.campaigns.empty")}
            </Card>
          )}
          {campaigns.length > 0 && filtered.length === 0 && (
            <Card className="p-6 text-center text-sm text-muted-foreground">
              {tr("surveyReport.screen.campaigns.emptyFiltered")}
            </Card>
          )}
          {open.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {tr("surveys.results.inProgress")}
              </p>
              {open.map(renderCampaign)}
            </div>
          )}
          {finished.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {tr("surveys.results.finished")}
              </p>
              {finished.map(renderCampaign)}
            </div>
          )}
        </div>
      )}

      <SurveyTemplateDialog
        mode={canEdit || dialog?.mode === "view" ? (dialog?.mode ?? null) : null}
        template={dialog?.template}
        categoryKey={dialog?.categoryKey}
        saving={tplMut.upsert.isPending || tplMut.copyHuma.isPending}
        onClose={() => setDialog(null)}
        onSave={(p) => void saveTemplate(p)}
      />
      <LaunchSurveyDialog
        template={canEdit ? launching : null}
        today={today}
        timeZone={timezone}
        launching={campMut.launch.isPending || tplMut.copyHuma.isPending}
        onClose={() => setLaunching(null)}
        onLaunch={(r) => void launch(r)}
      />
      <AlertDialog open={!!archivedChoice} onOpenChange={(v) => !v && setArchivedChoice(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {tr("surveyReport.screen.templates.archivedChoiceTitle", {
                name: archivedChoice?.template.name ?? "",
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {tr("surveyReport.screen.templates.archivedChoiceBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>{tr("common.cancel")}</AlertDialogCancel>
            {/* Outline like Cancel (it also closes the dialog), but it acts. */}
            <AlertDialogCancel onClick={() => void resolveArchived("huma")}>
              {tr("surveyReport.screen.templates.archivedChoiceHuma")}
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => void resolveArchived("mine")}>
              {tr("surveyReport.screen.templates.archivedChoiceMine")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!confirm} onOpenChange={(v) => !v && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmText?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirmText?.body}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tr("surveyReport.screen.campaigns.keep")}</AlertDialogCancel>
            <AlertDialogAction
              className={cn(
                confirm?.kind === "cancel" && "bg-destructive text-white hover:bg-destructive/90",
              )}
              onClick={() => void runConfirm()}
            >
              {confirmText?.action}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
