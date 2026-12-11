import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  UserMinus,
  User,
  MoreHorizontal,
  CheckCircle2,
  RotateCcw,
  Clock,
  Zap,
  Pencil,
  ArrowUp,
  ArrowDown,
  EyeOff,
  Eye,
  Plus,
  Layers,
  Trash2,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { OnbStep, OnbPhase } from "@/lib/sample-data";
import {
  checklistStats,
  markStepDone,
  offboardingChecklistFor,
  pendingAcross,
  validTask,
} from "@/lib/onboarding-model";
import { cn } from "@/lib/utils";
import {
  useActiveOrg,
  useChecklistSaver,
  useModuleAccess,
  usePayrollModel,
} from "@/lib/people/hooks";
import { usePeopleActions, PeopleActionError } from "@/lib/people/actions";
import { checklistTemplateQueryOptions, checklistsQueryOptions } from "@/lib/people/queries";
import { ModuleSettingsButton } from "@/components/settings/module-settings-button";
import { inOffboardingList, resolveListTarget } from "@/lib/people/model";
import { peopleErrorCode, type ChecklistState } from "@/lib/people/types";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { PendingTasks } from "@/components/pending-tasks";
import { translate, useT, type Lang, type TranslateVars } from "@/lib/i18n";

export const Route = createFileRoute("/dashboard/offboarding")({
  head: () =>
    humaHead(translate("offboarding.meta.title"), translate("offboarding.meta.description")),
  component: Offboarding,
  pendingComponent: () => <OffboardingNotice messageKey="people.loading" />,
  errorComponent: () => <OffboardingNotice messageKey="people.errors.failed" />,
  // `person` is an employee id; a name is still accepted for older links.
  validateSearch: (search: Record<string, unknown>): { person?: string } => ({
    person: typeof search.person === "string" ? search.person : undefined,
  }),
});

function OffboardingNotice({ messageKey, vars }: { messageKey: string; vars?: TranslateVars }) {
  const { t } = useT();
  return (
    <div className="space-y-8">
      <PageTitle>{t("offboarding.pageTitle")}</PageTitle>
      <Card className="p-6 text-center text-sm text-muted-foreground">
        <p>{t(messageKey, vars)}</p>
      </Card>
    </div>
  );
}

const CORAL = "#3A1747";
const VIOLET = "#3A1747";
const TURQ = "#3A1747";
/** Debounce for checklist saves (design 3.2). */
const SAVE_DELAY_MS = 600;

type LeavingCard = {
  id: string;
  name: string;
  role: string;
  area: string;
  lastDay: string;
  progress: number;
  stepsDone: number;
  stepsTotal: number;
  nextAction: string;
  owner: string;
  initials: string;
  /** Exit date reached: the process can be closed (`complete_offboarding`). */
  due: boolean;
};

// Formats an ISO date (YYYY-MM-DD) as a numeric date in the active language.
function formatIsoDate(iso: string, lang: Lang): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

type StepActions = {
  onAssign: (step: OnbStep) => void;
  onEdit: (step: OnbStep) => void;
  onDelete: (step: OnbStep) => void;
};

function StepRow({
  step,
  hidden,
  onToggle,
  canUp,
  canDown,
  onUp,
  onDown,
  onHide,
  onAssign,
  onEdit,
  onDelete,
  readOnly,
}: {
  step: OnbStep;
  hidden?: boolean;
  /** View-only access: every edit control is disabled. */
  readOnly: boolean;
  onToggle: (id: number) => void;
  canUp: boolean;
  canDown: boolean;
  onUp: () => void;
  onDown: () => void;
  onHide: () => void;
} & StepActions) {
  const { t, lang } = useT();
  return (
    <li
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 transition-shadow hover:shadow-sm",
        hidden && "border-dashed opacity-60",
      )}
    >
      <Checkbox
        checked={step.done}
        onCheckedChange={() => onToggle(step.id)}
        disabled={readOnly}
        className="shrink-0"
        aria-label={t("offboarding.step.completeAria", { title: step.title })}
      />
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm font-medium", step.done && "text-muted-foreground line-through")}>
          {step.title}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <User className="h-3 w-3" /> {step.owner}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" />{" "}
            {/^\d{4}-/.test(step.due) ? formatIsoDate(step.due, lang) : step.due}
          </span>
          {step.automation && (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-primary">
              <Zap className="h-3 w-3" /> {step.automation}
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 text-xs"
          disabled={readOnly}
          onClick={() => onAssign(step)}
        >
          <User className="h-3.5 w-3.5" />
          {t("offboarding.step.assign")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 text-xs"
          disabled={readOnly}
          onClick={() => onEdit(step)}
        >
          <Pencil className="h-3.5 w-3.5" />
          {t("offboarding.step.edit")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 text-xs"
          disabled={readOnly}
          onClick={onHide}
          title={hidden ? t("offboarding.step.showAgainTitle") : t("offboarding.step.hideTitle")}
        >
          {hidden ? (
            <>
              <Eye className="h-3.5 w-3.5" />
              {t("offboarding.step.show")}
            </>
          ) : (
            <>
              <EyeOff className="h-3.5 w-3.5" />
              {t("offboarding.step.hide")}
            </>
          )}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          disabled={readOnly || !canUp}
          onClick={onUp}
          aria-label={t("offboarding.step.moveUpAria")}
        >
          <ArrowUp className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          disabled={readOnly || !canDown}
          onClick={onDown}
          aria-label={t("offboarding.step.moveDownAria")}
        >
          <ArrowDown className="h-4 w-4" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              disabled={readOnly}
              aria-label={t("offboarding.step.moreActionsAria", { title: step.title })}
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onToggle(step.id)}>
              <CheckCircle2 className="h-4 w-4" />{" "}
              {step.done ? t("offboarding.step.markPending") : t("offboarding.step.markDone")}
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => onDelete(step)}
            >
              <Trash2 className="h-4 w-4" /> {t("offboarding.step.delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

function PhaseCard({
  phase,
  index,
  total,
  hiddenIds,
  onToggle,
  onMoveStep,
  onMovePhaseUp,
  onMovePhaseDown,
  onHideStep,
  onUnhideStep,
  onAssign,
  onEdit,
  onDelete,
  readOnly,
}: StepActions & {
  readOnly: boolean;
  phase: OnbPhase;
  index: number;
  total: number;
  hiddenIds: Set<number>;
  onToggle: (phaseId: string, stepId: number) => void;
  onMoveStep: (phaseId: string, stepIdx: number, dir: -1 | 1) => void;
  onMovePhaseUp: () => void;
  onMovePhaseDown: () => void;
  onHideStep: (id: number) => void;
  onUnhideStep: (id: number) => void;
}) {
  const { t } = useT();
  // Hidden tasks are shown and restored inside their own phase.
  const [showHidden, setShowHidden] = useState(false);
  const hiddenHere = phase.steps.filter((s) => hiddenIds.has(s.id)).length;
  const visibleSteps = showHidden ? phase.steps : phase.steps.filter((s) => !hiddenIds.has(s.id));
  const done = phase.steps.filter((s) => s.done).length;
  const pct = phase.steps.length ? Math.round((done / phase.steps.length) * 100) : 0;
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">{phase.title}</h3>
          <p className="text-sm text-muted-foreground">{phase.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <div
            className="rounded-full px-3 py-1 text-xs font-semibold text-white"
            style={{ background: CORAL }}
          >
            {t("offboarding.phase.completed", { done, total: phase.steps.length })}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            disabled={readOnly || index === 0}
            onClick={onMovePhaseUp}
            aria-label={t("offboarding.phase.moveUpAria")}
          >
            <ArrowUp className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            disabled={readOnly || index === total - 1}
            onClick={onMovePhaseDown}
            aria-label={t("offboarding.phase.moveDownAria")}
          >
            <ArrowDown className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <div className="mt-4">
        <Progress value={pct} />
      </div>
      <ul className="mt-4 space-y-2">
        {visibleSteps.length === 0 && (
          <li className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
            {t("offboarding.phase.empty")}
          </li>
        )}
        {visibleSteps.map((s, i) => (
          <StepRow
            key={s.id}
            step={s}
            onToggle={(id) => onToggle(phase.id, id)}
            canUp={i > 0}
            canDown={i < visibleSteps.length - 1}
            onUp={() => onMoveStep(phase.id, phase.steps.indexOf(s), -1)}
            onDown={() => onMoveStep(phase.id, phase.steps.indexOf(s), 1)}
            hidden={hiddenIds.has(s.id)}
            onHide={() => (hiddenIds.has(s.id) ? onUnhideStep(s.id) : onHideStep(s.id))}
            onAssign={onAssign}
            onEdit={onEdit}
            onDelete={onDelete}
            readOnly={readOnly}
          />
        ))}
      </ul>
      {hiddenHere > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-2 gap-1.5 text-muted-foreground"
          onClick={() => setShowHidden((v) => !v)}
        >
          {showHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          {showHidden
            ? t("offboarding.phase.collapseHidden")
            : t("offboarding.phase.showHidden", { count: hiddenHere })}
        </Button>
      )}
    </Card>
  );
}

function PeopleInProgress({
  selected,
  onSelect,
  onCancelExit,
  canCancel,
  onComplete,
  canComplete,
  completingId,
  people,
}: {
  selected: string;
  onSelect: (id: string) => void;
  onCancelExit: (p: { id: string; name: string }) => void;
  /** payroll:edit or offboarding:edit (same gate as `cancel_exit`). */
  canCancel: boolean;
  onComplete: (p: { id: string; name: string }) => void;
  /** offboarding:edit (same gate as `complete_offboarding`). */
  canComplete: boolean;
  completingId: string | null;
  people: LeavingCard[];
}) {
  const { t } = useT();
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <UserMinus className="h-4 w-4" style={{ color: CORAL }} />
          <h3 className="text-lg font-semibold">{t("offboarding.people.title")}</h3>
        </div>
        <Badge variant="secondary">{t("offboarding.people.count", { count: people.length })}</Badge>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {people.map((p) => {
          const active = p.id === selected;
          return (
            <div
              key={p.id}
              onClick={() => onSelect(p.id)}
              className={cn(
                "text-left rounded-2xl border p-4 transition-all hover:shadow-md",
                active ? "border-primary ring-2 ring-primary/20 bg-primary/5" : "border-border",
              )}
            >
              <div className="flex items-center gap-3">
                <div
                  className="grid h-12 w-12 place-items-center rounded-full text-sm font-bold text-white"
                  style={{ background: CORAL }}
                >
                  {p.initials}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-semibold">{p.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {p.role} · {p.area}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                <span>{t("offboarding.people.lastDay", { date: p.lastDay })}</span>
                <span className="font-semibold text-foreground">{p.progress}%</span>
              </div>
              <Progress value={p.progress} className="mt-1.5" />
              <p className="mt-2 text-xs text-muted-foreground">
                {t("offboarding.people.stepsDone", { done: p.stepsDone, total: p.stepsTotal })}
              </p>
              <div className="mt-3 rounded-lg bg-muted/50 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("offboarding.people.nextAction")}
                </p>
                <p className="mt-0.5 text-sm font-medium">{p.nextAction}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {t("offboarding.people.owner", { owner: p.owner })}
                </p>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  className="flex-1"
                  variant={active ? "default" : "outline"}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(p.id);
                  }}
                >
                  {t("offboarding.people.view")}
                </Button>
                {p.due ? (
                  <Button
                    variant="outline"
                    className="gap-1.5"
                    disabled={!canComplete || completingId !== null}
                    onClick={(e) => {
                      e.stopPropagation();
                      onComplete({ id: p.id, name: p.name });
                    }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> {t("offboarding.people.completeExit")}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    className="gap-1.5 border-rose-500/40 text-rose-600 hover:bg-rose-500/10 dark:text-rose-300"
                    disabled={!canCancel}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCancelExit({ id: p.id, name: p.name });
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> {t("offboarding.people.cancelExit")}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function Offboarding() {
  const { t } = useT();
  const access = useModuleAccess();
  if (access.offboarding === "none")
    return (
      <OffboardingNotice
        messageKey="shell.noModuleAccess"
        vars={{ module: t("shell.nav.offboarding") }}
      />
    );
  return <OffboardingModule />;
}

function OffboardingModule() {
  const { t, lang } = useT();
  const model = usePayrollModel();
  const today = model.today;
  const access = useModuleAccess();
  // Checklist edits need offboarding:edit; cancelling an exit also accepts payroll:edit.
  const canEditChecklist = access.offboarding === "edit";
  const canCancel = access.offboarding === "edit" || access.payroll === "edit";
  const actions = usePeopleActions();
  // Rule 1.6: offboarding list = lifecycle leaving or stage offboarding.
  const leaving = model.leaving.filter(inOffboardingList);
  const [cancelPerson, setCancelPerson] = useState<{ id: string; name: string } | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [completingId, setCompletingId] = useState<string | null>(null);

  // ---- Checklists: one per person, stored on the server (kind "offboarding") ----
  const { orgId } = useActiveOrg();
  const checklistsQuery = useQuery(checklistsQueryOptions(orgId, "offboarding"));
  const serverChecklists = useMemo(
    () =>
      Object.fromEntries(
        (checklistsQuery.data?.items ?? []).map((i) => [
          i.employeeId,
          { state: i.state, version: i.version },
        ]),
      ),
    [checklistsQuery.data],
  );
  // PL-07: new checklists come from the company template (part of "ready", so an edit never
  // saves the built-in default while the template is still loading).
  const templateQuery = useQuery(checklistTemplateQueryOptions(orgId, "offboarding"));
  const companyTemplate = templateQuery.data?.template;
  const checklistsReady = checklistsQuery.isSuccess && templateQuery.isSuccess;
  const canEdit = canEditChecklist && checklistsReady;
  const saveChecklist = useChecklistSaver("offboarding");

  // Edits not yet confirmed by the server, per employee. They win over the cached copy, so
  // a refetch never overwrites what the user is changing.
  const [local, setLocal] = useState<Record<string, ChecklistState>>({});
  const localRef = useRef(local);
  const setLocalState = useCallback((next: Record<string, ChecklistState>) => {
    localRef.current = next;
    setLocal(next);
  }, []);
  const versionsRef = useRef<Record<string, number>>({});
  const pendingRef = useRef<Record<string, ChecklistState>>({});
  const inFlightRef = useRef(new Set<string>());
  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const serverRef = useRef(serverChecklists);
  serverRef.current = serverChecklists;

  const stateFor = (id: string, exitDate: string): ChecklistState =>
    local[id] ??
    serverChecklists[id]?.state ?? {
      phases: offboardingChecklistFor(exitDate, companyTemplate),
      hiddenStepIds: [],
      hiddenPhaseIds: [],
    };
  const phasesFor = (id: string, exitDate: string) => stateFor(id, exitDate).phases;

  // One save in flight per employee; the latest pending state goes next with the version the
  // previous save returned, so our own saves never collide on `stale_version`.
  const flush = useCallback(
    async (id: string) => {
      clearTimeout(timersRef.current[id]);
      delete timersRef.current[id];
      if (inFlightRef.current.has(id)) return;
      const state = pendingRef.current[id];
      if (!state) return;
      delete pendingRef.current[id];
      inFlightRef.current.add(id);
      // The newest version we know of: our last save, or a newer one a refetch brought in.
      const expected = Math.max(versionsRef.current[id] ?? 0, serverRef.current[id]?.version ?? 0);
      const without = () => {
        const rest = { ...localRef.current };
        delete rest[id];
        return rest;
      };
      try {
        versionsRef.current[id] = await saveChecklist(id, state, expected);
      } catch {
        // The saver already showed the error (and refetched on `stale_version`): show the
        // server copy again and drop what was queued.
        inFlightRef.current.delete(id);
        delete pendingRef.current[id];
        delete versionsRef.current[id];
        setLocalState(without());
        return;
      }
      inFlightRef.current.delete(id);
      if (pendingRef.current[id]) void flush(id);
      // The cache now holds this same state (the saver wrote it).
      else if (localRef.current[id] === state) setLocalState(without());
    },
    [saveChecklist, setLocalState],
  );

  // Flush pending saves when leaving the page.
  useEffect(
    () => () => {
      for (const id of Object.keys(pendingRef.current)) void flush(id);
    },
    [flush],
  );

  /** Applies a user edit to one person's checklist and schedules the save. */
  const updateChecklist = (
    id: string,
    exitDate: string,
    fn: (s: ChecklistState) => ChecklistState,
    immediate = false,
  ) => {
    if (!canEdit || !id) return;
    const base = localRef.current[id] ?? stateFor(id, exitDate);
    const next = fn(base);
    if (next === base) return;
    setLocalState({ ...localRef.current, [id]: next });
    pendingRef.current[id] = next;
    clearTimeout(timersRef.current[id]);
    if (immediate) void flush(id);
    else timersRef.current[id] = setTimeout(() => void flush(id), SAVE_DELAY_MS);
  };

  const [selectedPerson, setSelectedPerson] = useState("");
  const { person: targetPerson } = Route.useSearch();
  // A link to someone not leaving (e.g. from an active employee's profile): say so and select
  // nobody, instead of silently showing another person's exit.
  const target = resolveListTarget(leaving, selectedPerson, targetPerson);
  const targetMissing = target.missing;
  const currentPerson = target.current;
  const currentId = currentPerson?.id ?? "";
  const currentExit = currentPerson?.exitDate ?? today;
  const currentState = stateFor(currentId, currentExit);
  const phases = currentState.phases;
  const hiddenIds = useMemo(() => new Set(currentState.hiddenStepIds), [currentState]);
  const setPhases = (fn: (ps: OnbPhase[]) => OnbPhase[]) =>
    updateChecklist(currentId, currentExit, (s) => {
      const next = fn(s.phases);
      return next === s.phases ? s : { ...s, phases: next };
    });
  const setHiddenIds = (fn: (ids: Set<number>) => Set<number>) =>
    updateChecklist(currentId, currentExit, (s) => ({
      ...s,
      hiddenStepIds: [...fn(new Set(s.hiddenStepIds))],
    }));

  // Save right away what was pending for the previous person when switching.
  const prevIdRef = useRef(currentId);
  useEffect(() => {
    const prev = prevIdRef.current;
    prevIdRef.current = currentId;
    if (prev && prev !== currentId && pendingRef.current[prev]) void flush(prev);
  }, [currentId, flush]);

  const people: LeavingCard[] = leaving.map((p) => {
    const c = checklistStats(phasesFor(p.id, p.exitDate));
    return {
      id: p.id,
      name: p.name,
      role: p.role,
      area: p.dept,
      lastDay: formatIsoDate(p.exitDate, lang),
      progress: c.progress,
      stepsDone: c.done,
      stepsTotal: c.total,
      nextAction: c.next?.title ?? t("offboarding.people.checklistComplete"),
      owner: c.next?.owner ?? p.lead,
      initials: p.name
        .split(" ")
        .map((w) => w[0])
        .slice(0, 2)
        .join(""),
      due: p.stage === "offboarding" && p.exitDate <= today,
    };
  });

  const pendingRows = pendingAcross(
    leaving.map((p) => ({ id: p.id, name: p.name, phases: phasesFor(p.id, p.exitDate) })),
    today,
  );
  const completeTask = (taskId: number) => {
    if (!canEdit) return;
    const row = pendingRows.find((r) => r.task.id === taskId);
    if (!row) return;
    if (row.personId === currentId) {
      setPhases((ps) => markStepDone(ps, row.stepId));
      return;
    }
    const person = leaving.find((p) => p.id === row.personId);
    updateChecklist(
      row.personId,
      person?.exitDate ?? today,
      (s) => ({ ...s, phases: markStepDone(s.phases, row.stepId) }),
      true,
    );
  };
  const checklistRef = useRef<HTMLDivElement | null>(null);

  const confirmCancelExit = async () => {
    if (!cancelPerson || cancelling) return;
    setCancelling(true);
    try {
      await actions.cancelExit(cancelPerson);
      setCancelPerson(null);
      toast.success(t("offboarding.toast.exitCancelled"));
    } catch (error) {
      const code = error instanceof PeopleActionError ? error.code : peopleErrorCode(error);
      toast.error(t(`people.errors.${code}`));
    } finally {
      setCancelling(false);
    }
  };

  // After the exit date the process stays open until someone closes it (stage → exited).
  const completeExit = async (person: { id: string; name: string }) => {
    if (completingId) return;
    setCompletingId(person.id);
    try {
      await actions.completeOffboarding(person);
      toast.success(t("offboarding.toast.exitCompleted"));
    } catch (error) {
      const code = error instanceof PeopleActionError ? error.code : peopleErrorCode(error);
      toast.error(t(`people.errors.${code}`));
    } finally {
      setCompletingId(null);
    }
  };

  const toggle = (phaseId: string, stepId: number) =>
    setPhases((ps) =>
      ps.map((p) =>
        p.id === phaseId
          ? { ...p, steps: p.steps.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s)) }
          : p,
      ),
    );

  const moveStep = (phaseId: string, i: number, dir: -1 | 1) =>
    setPhases((ps) =>
      ps.map((p) => {
        if (p.id !== phaseId) return p;
        const j = i + dir;
        if (j < 0 || j >= p.steps.length) return p;
        const steps = [...p.steps];
        [steps[i], steps[j]] = [steps[j], steps[i]];
        return { ...p, steps };
      }),
    );

  const movePhase = (i: number, dir: -1 | 1) =>
    setPhases((ps) => {
      const j = i + dir;
      if (j < 0 || j >= ps.length) return ps;
      const next = [...ps];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const hideStep = (id: number) =>
    setHiddenIds((s) => {
      const n = new Set(s);
      n.add(id);
      return n;
    });
  const unhideStep = (id: number) =>
    setHiddenIds((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });

  // ---- Create / edit / assign / delete tasks and phases ----
  const areas = Array.from(new Set(model.all.map((p) => p.dept))).sort();
  const [taskDialog, setTaskDialog] = useState<{
    mode: "new" | "edit" | "assign";
    step?: OnbStep;
  } | null>(null);
  const [taskForm, setTaskForm] = useState({
    phaseId: "",
    title: "",
    area: "",
    person: "",
    due: today,
  });
  const [deleteStep, setDeleteStep] = useState<OnbStep | null>(null);
  const [phaseDialog, setPhaseDialog] = useState(false);
  const [phaseForm, setPhaseForm] = useState({ title: "", subtitle: "" });
  const phaseOf = (stepId: number) =>
    phases.find((p) => p.steps.some((s) => s.id === stepId))?.id ?? "";
  const openTask = (mode: "new" | "edit" | "assign", step?: OnbStep) => {
    setTaskForm({
      phaseId: step ? phaseOf(step.id) : (phases[0]?.id ?? ""),
      title: step?.title ?? "",
      area: step?.area ?? step?.owner ?? "",
      person: step?.person ?? "",
      due: step?.due && /^\d{4}-/.test(step.due) ? step.due : today,
    });
    setTaskDialog({ mode, step });
  };
  const saveTask = () => {
    if (!taskDialog) return;
    if (!taskForm.phaseId) {
      toast.error(t("offboarding.toast.needPhase"));
      return;
    }
    if (!validTask(taskForm)) {
      toast.error(t("offboarding.toast.invalidTask"));
      return;
    }
    const person = taskForm.person.trim();
    const fields = {
      title: taskForm.title.trim(),
      area: taskForm.area.trim(),
      person,
      owner: person ? `${taskForm.area.trim()} · ${person}` : taskForm.area.trim(),
      due: taskForm.due,
    };
    if (taskDialog.step) {
      const id = taskDialog.step.id;
      const updated = { ...taskDialog.step, ...fields };
      const from = phaseOf(id);
      // Same phase: replaced in place. Another phase: moved to the end of the new one.
      setPhases((ps) =>
        from === taskForm.phaseId
          ? ps.map((p) => ({ ...p, steps: p.steps.map((s) => (s.id === id ? updated : s)) }))
          : ps.map((p) =>
              p.id === from
                ? { ...p, steps: p.steps.filter((s) => s.id !== id) }
                : p.id === taskForm.phaseId
                  ? { ...p, steps: [...p.steps, updated] }
                  : p,
            ),
      );
      toast.success(
        taskDialog.mode === "assign"
          ? t("offboarding.toast.assigned", { owner: fields.owner })
          : t("offboarding.toast.updated"),
      );
    } else {
      const step: OnbStep = { id: Date.now(), done: false, ...fields };
      setPhases((ps) =>
        ps.map((p) => (p.id === taskForm.phaseId ? { ...p, steps: [...p.steps, step] } : p)),
      );
      toast.success(t("offboarding.toast.created"));
    }
    setTaskDialog(null);
  };
  const confirmDeleteStep = () => {
    if (!deleteStep) return;
    setPhases((ps) =>
      ps.map((p) => ({ ...p, steps: p.steps.filter((s) => s.id !== deleteStep.id) })),
    );
    setDeleteStep(null);
    toast.success(t("offboarding.toast.deleted"));
  };
  const savePhase = () => {
    if (!phaseForm.title.trim()) return;
    setPhases((ps) => [
      ...ps,
      {
        id: `off-${Date.now()}`,
        title: phaseForm.title.trim(),
        subtitle: phaseForm.subtitle.trim(),
        steps: [],
      },
    ]);
    setPhaseForm({ title: "", subtitle: "" });
    setPhaseDialog(false);
    toast.success(t("offboarding.toast.phaseCreated"));
  };
  const stepActions: StepActions = {
    onAssign: (s) => openTask("assign", s),
    onEdit: (s) => openTask("edit", s),
    onDelete: setDeleteStep,
  };

  const selectAndScroll = (id: string) => {
    setSelectedPerson(id);
    setTimeout(
      () => checklistRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      60,
    );
  };
  useEffect(() => {
    const hit =
      targetPerson && leaving.find((p) => p.id === targetPerson || p.name === targetPerson);
    if (hit) selectAndScroll(hit.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetPerson, leaving.length]);

  const stats = useMemo(
    () => [
      {
        labelKey: "offboarding.stats.inProgress" as const,
        value: String(people.length),
        Icon: UserMinus,
        tone: "coral" as const,
      },
    ],
    [people.length],
  );

  const current = people.find((h) => h.id === currentId);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle>{t("offboarding.pageTitle")}</PageTitle>
        {/* PL-07: the offboarding checklist template lives in Ajustes → Onboarding. */}
        <ModuleSettingsButton
          group="onboarding"
          hash="offboarding-checklist"
          section="offboardingChecklist"
        />
      </div>

      {targetMissing && (
        <p
          role="status"
          className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground"
        >
          {t("offboarding.notInList")}
        </p>
      )}

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2">
        {stats.map((k) => {
          const tones = {
            coral: { bg: "#FF9EC7", color: CORAL },
            violet: { bg: "#A9C9EE", color: VIOLET },
            turq: { bg: "#A9C9EE", color: TURQ },
          };
          const tone = tones[k.tone];
          return (
            <Card key={k.labelKey} className="p-5">
              <div className="flex items-center gap-3">
                <div
                  className="grid h-11 w-11 place-items-center rounded-xl"
                  style={{ background: tone.bg, color: tone.color }}
                >
                  <k.Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">
                    {t(k.labelKey)}
                  </p>
                  <p className="mt-1 text-3xl font-black tracking-tight">{k.value}</p>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <PeopleInProgress
        people={people}
        selected={current?.id ?? ""}
        onSelect={selectAndScroll}
        canCancel={canCancel}
        canComplete={canEditChecklist}
        completingId={completingId}
        onComplete={(p) => void completeExit(p)}
        onCancelExit={(p) => {
          const person = model.all.find((x) => x.id === p.id);
          if (person?.lifecycle === "En proceso de baja") setCancelPerson(p);
          else toast.info(t("offboarding.toast.exitAlreadyDone"));
        }}
      />

      <Dialog
        open={!!cancelPerson}
        onOpenChange={(v) => !v && !cancelling && setCancelPerson(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("offboarding.cancelDialog.title")}</DialogTitle>
          </DialogHeader>
          <p>{t("offboarding.cancelDialog.body", { name: cancelPerson?.name ?? "" })}</p>
          <DialogFooter>
            <Button variant="outline" disabled={cancelling} onClick={() => setCancelPerson(null)}>
              {t("offboarding.cancelDialog.back")}
            </Button>
            <Button disabled={cancelling} onClick={() => void confirmCancelExit()}>
              {t("offboarding.cancelDialog.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {people.length === 0 && <p className="text-muted-foreground">{t("offboarding.empty")}</p>}
      {current && (checklistsQuery.isPending || templateQuery.isPending) && (
        <Card className="p-6 text-center text-sm text-muted-foreground">
          {t("offboarding.checklist.loading")}
        </Card>
      )}
      {current && (checklistsQuery.isError || templateQuery.isError) && (
        <Card className="p-6 text-center text-sm text-muted-foreground">
          <p>
            {t(`people.errors.${peopleErrorCode(checklistsQuery.error ?? templateQuery.error)}`)}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => {
              if (checklistsQuery.isError) void checklistsQuery.refetch();
              if (templateQuery.isError) void templateQuery.refetch();
            }}
          >
            {t("offboarding.retry")}
          </Button>
        </Card>
      )}
      {/* Checklist */}
      <div
        ref={checklistRef}
        className={cn("space-y-4 scroll-mt-24", (!current || !checklistsReady) && "hidden")}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              {t("offboarding.checklist.title")}
            </h2>
            <p className="text-xs text-muted-foreground">{t("offboarding.checklist.subtitle")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={current?.id ?? ""} onValueChange={setSelectedPerson}>
              <SelectTrigger className="w-[260px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {people.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} · {p.role}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              className="gap-1.5"
              disabled={!canEdit}
              onClick={() => setPhaseDialog(true)}
            >
              <Layers className="h-4 w-4" /> {t("offboarding.checklist.newPhase")}
            </Button>
            <Button
              variant="outline"
              className="gap-1.5"
              disabled={!canEdit}
              onClick={() => openTask("new")}
            >
              <Plus className="h-4 w-4" /> {t("offboarding.checklist.newTask")}
            </Button>
          </div>
        </div>

        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold">{current?.name}</p>
              <p className="text-xs text-muted-foreground">
                {t("offboarding.checklist.personLastDay", {
                  role: current?.role ?? "",
                  date: current?.lastDay ?? "",
                })}
              </p>
            </div>
            <Badge variant="secondary">
              {t("offboarding.checklist.showingProcess", {
                name: current?.name.split(" ")[0] ?? "",
              })}
            </Badge>
          </div>
        </Card>

        {phases.map((p, i) => (
          <PhaseCard
            key={p.id}
            phase={p}
            index={i}
            total={phases.length}
            hiddenIds={hiddenIds}
            onToggle={toggle}
            onMoveStep={moveStep}
            onMovePhaseUp={() => movePhase(i, -1)}
            onMovePhaseDown={() => movePhase(i, 1)}
            onHideStep={hideStep}
            onUnhideStep={unhideStep}
            readOnly={!canEdit}
            {...stepActions}
          />
        ))}
      </div>

      <Dialog open={!!taskDialog} onOpenChange={(v) => !v && setTaskDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {taskDialog?.mode === "new"
                ? t("offboarding.taskDialog.newTitle")
                : taskDialog?.mode === "assign"
                  ? t("offboarding.taskDialog.assignTitle")
                  : t("offboarding.taskDialog.editTitle")}
            </DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveTask();
            }}
          >
            {taskDialog?.mode === "assign" ? (
              <p className="text-sm text-muted-foreground">{taskDialog.step?.title}</p>
            ) : (
              <>
                <div>
                  <Label htmlFor="off-task-phase" required>
                    {t("offboarding.taskDialog.phase")}
                  </Label>
                  <Select
                    value={taskForm.phaseId}
                    onValueChange={(v) => setTaskForm({ ...taskForm, phaseId: v })}
                  >
                    <SelectTrigger id="off-task-phase" className="mt-1">
                      <SelectValue placeholder={t("offboarding.taskDialog.phasePlaceholder")} />
                    </SelectTrigger>
                    <SelectContent>
                      {phases.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="off-task-name" required>
                    {t("offboarding.taskDialog.name")}
                  </Label>
                  <Input
                    id="off-task-name"
                    className="mt-1"
                    required
                    value={taskForm.title}
                    onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                  />
                </div>
              </>
            )}
            <div>
              <Label htmlFor="off-task-area" required>
                {t("offboarding.taskDialog.area")}
              </Label>
              <Input
                id="off-task-area"
                className="mt-1"
                required
                list="off-task-areas"
                value={taskForm.area}
                onChange={(e) => setTaskForm({ ...taskForm, area: e.target.value, person: "" })}
              />
              <datalist id="off-task-areas">
                {areas.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </div>
            <div>
              <Label htmlFor="off-task-person">
                {taskDialog?.mode === "assign"
                  ? t("offboarding.taskDialog.person")
                  : t("offboarding.taskDialog.personOptional")}
              </Label>
              <Input
                id="off-task-person"
                className="mt-1"
                list="off-task-people"
                required={taskDialog?.mode === "assign"}
                value={taskForm.person}
                onChange={(e) => setTaskForm({ ...taskForm, person: e.target.value })}
              />
              <datalist id="off-task-people">
                {model.active
                  .filter(
                    (p) =>
                      !taskForm.area || p.dept.toLowerCase() === taskForm.area.trim().toLowerCase(),
                  )
                  .map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
              </datalist>
            </div>
            {taskDialog?.mode !== "assign" && (
              <div>
                <Label htmlFor="off-task-due" required>
                  {t("offboarding.taskDialog.due")}
                </Label>
                <Input
                  id="off-task-due"
                  className="mt-1"
                  type="date"
                  required
                  value={taskForm.due}
                  onChange={(e) => setTaskForm({ ...taskForm, due: e.target.value })}
                />
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTaskDialog(null)}>
                {t("offboarding.taskDialog.cancel")}
              </Button>
              <Button type="submit">
                {taskDialog?.mode === "new"
                  ? t("offboarding.taskDialog.create")
                  : taskDialog?.mode === "assign"
                    ? t("offboarding.taskDialog.assign")
                    : t("offboarding.taskDialog.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={phaseDialog} onOpenChange={setPhaseDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("offboarding.phaseDialog.title")}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              savePhase();
            }}
          >
            <div>
              <Label htmlFor="off-phase-name" required>
                {t("offboarding.phaseDialog.name")}
              </Label>
              <Input
                id="off-phase-name"
                className="mt-1"
                required
                placeholder={t("offboarding.phaseDialog.namePlaceholder")}
                value={phaseForm.title}
                onChange={(e) => setPhaseForm({ ...phaseForm, title: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="off-phase-sub">{t("offboarding.phaseDialog.description")}</Label>
              <Input
                id="off-phase-sub"
                className="mt-1"
                value={phaseForm.subtitle}
                onChange={(e) => setPhaseForm({ ...phaseForm, subtitle: e.target.value })}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPhaseDialog(false)}>
                {t("offboarding.phaseDialog.cancel")}
              </Button>
              <Button type="submit" disabled={!phaseForm.title.trim()}>
                {t("offboarding.phaseDialog.create")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteStep} onOpenChange={(v) => !v && setDeleteStep(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("offboarding.deleteDialog.title")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm">{deleteStep?.title}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteStep(null)}>
              {t("offboarding.deleteDialog.cancel")}
            </Button>
            <Button variant="destructive" onClick={confirmDeleteStep}>
              {t("offboarding.deleteDialog.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Pending: Today / Tomorrow / Next 7 days. */}
      <PendingTasks
        title={t("offboarding.pendingTitle")}
        tasks={pendingRows.map((r) => r.task)}
        doneIds={pendingRows.filter((r) => r.done).map((r) => r.task.id)}
        onComplete={completeTask}
        readOnly={!canEdit}
        accent="bg-rose-500/12 text-rose-600 dark:text-rose-300"
      />
    </div>
  );
}
