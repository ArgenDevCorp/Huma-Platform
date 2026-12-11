import { createFileRoute, Link } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { translate, useT } from "@/lib/i18n";
import { PageTitle } from "@/components/page-title";
import { useEffect, useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  UserPlus,
  CheckCircle2,
  Calendar as CalIcon,
  Clock,
  User,
  Zap,
  MoreHorizontal,
  Link2,
  ListChecks,
  Pencil,
  ArrowUp,
  ArrowDown,
  GripVertical,
  UserSearch,
  HelpCircle,
  HeartHandshake,
  EyeOff,
  Eye,
  Plus,
  Layers,
  Trash2,
  Flag,
  Rocket,
  UserCheck,
} from "lucide-react";
import type { OnbStep, OnbPhase } from "@/lib/sample-data";
import { cn } from "@/lib/utils";
import { PendingTasks } from "@/components/pending-tasks";
import { BuddyAssignmentsList, BuddyPanel } from "@/components/onboarding/buddy-panel";
import { Combobox } from "@/components/combobox";
import { areaMatchesDepartment, areaOptions, personOptions } from "@/lib/combobox/options";
import { usePortalAccess } from "@/lib/portal/admin-hooks";
import { useBuddyOverview } from "@/lib/buddy/hooks";
import { buddyNameFor } from "@/lib/buddy/assignments";
import { PreboardingLinkDialog } from "@/components/onboarding/preboarding-link-dialog";
import {
  FinishOnboardingDialog,
  type FinishOnboardingTarget,
} from "@/components/onboarding/finish-onboarding-dialog";
import {
  LifecycleActionDialog,
  type LifecycleTarget,
} from "@/components/person/lifecycle-action-dialog";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useActiveOrg,
  useChecklistSaver,
  useChecklists,
  useModuleAccess,
  useOrgCatalog,
  usePayrollModel,
} from "@/lib/people/hooks";
import { usePeopleActions } from "@/lib/people/actions";
import {
  checklistTemplateQueryOptions,
  checklistsQueryOptions,
  peopleKeys,
} from "@/lib/people/queries";
import { PeopleActionError } from "@/lib/people/actions";
import { inOnboardingList, onboardingNotStarted, resolveListTarget } from "@/lib/people/model";
import { peopleErrorCode, type ChecklistRow, type ChecklistState } from "@/lib/people/types";
import { addDays } from "@/lib/org-today";
import {
  checklistFor,
  checklistStats,
  pendingAcross,
  markStepDone,
  isStaleLifecycleError,
  onboardingLifecycleButton,
  pendingStepCount,
  selectionAfterFinish,
  stepResponsible,
  isLeaderArea,
  isManagerStep,
  validTask,
  type OnboardingLifecycleButton,
} from "@/lib/onboarding-model";
import { reorderTask } from "@/lib/task-order";
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  closestCenter,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ModuleSettingsButton } from "@/components/settings/module-settings-button";

export const Route = createFileRoute("/dashboard/onboarding")({
  head: () =>
    humaHead(translate("onboarding.meta.title"), translate("onboarding.meta.description")),
  component: Onboarding,
  validateSearch: (search: Record<string, unknown>): { person?: string } => ({
    person: typeof search.person === "string" ? search.person : undefined,
  }),
});

const VIOLET = "#3A1747";
const TURQ = "#3A1747";

// Links each task in "Pendientes de Onboarding" to its equivalent step
// inside the phased checklist, to keep a single completion state.
const TASK_TO_STEP: Record<number, number> = {
  1: 201, // Send welcome email
  2: 301, // Schedule meeting with stakeholders
  3: 302, // First-week check-in
  4: 402, // Send first-month survey
  5: 102, // Prepare access and equipment
  6: 104, // Assign buddy and day-1 agenda
};

function StepRow({
  step,
  buddyName,
  managerName,
  hidden,
  onToggle,
  onHide,
  onEdit,
  onDelete,
  onMoveUp,
  onMoveDown,
  onToggleBuddy,
  readOnly,
}: {
  step: OnbStep;
  /** The hire's live referente (shown as responsible of referente steps). */
  buddyName: string | null;
  managerName: string | null;
  hidden?: boolean;
  readOnly?: boolean;
  onToggleBuddy: () => void;
  onToggle: () => void;
  onHide: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}) {
  const { t } = useT();
  const managerStep = isManagerStep(step);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: step.id,
    disabled: readOnly,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "relative flex flex-wrap items-center gap-3 rounded-md border border-border bg-card p-3",
        hidden && "border-dashed opacity-60",
        isDragging && "z-10 shadow-lg ring-2 ring-primary/30",
      )}
    >
      {!readOnly && (
        <div className="flex items-center">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 cursor-grab touch-none active:cursor-grabbing"
            aria-label={t("onboarding.step.move", { title: step.title })}
            {...attributes}
            {...listeners}
          >
            <GripVertical />
          </Button>
          <div className="flex flex-col">
            <Button
              variant="ghost"
              size="icon"
              className="h-4 w-6"
              aria-label={t("onboarding.step.moveUp", { title: step.title })}
              title={t("onboarding.step.moveUpTitle")}
              disabled={!onMoveUp}
              onClick={onMoveUp}
            >
              <ArrowUp className="h-3 w-3" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-4 w-6"
              aria-label={t("onboarding.step.moveDown", { title: step.title })}
              title={t("onboarding.step.moveDownTitle")}
              disabled={!onMoveDown}
              onClick={onMoveDown}
            >
              <ArrowDown className="h-3 w-3" />
            </Button>
          </div>
        </div>
      )}
      <Checkbox
        aria-label={t("onboarding.step.complete", { title: step.title })}
        checked={step.done}
        disabled={readOnly}
        onCheckedChange={onToggle}
      />
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm font-medium", step.done && "line-through text-muted-foreground")}>
          {step.title}
        </p>
        <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
          <span
            className={cn(
              managerStep && !managerName && "font-medium text-amber-700 dark:text-amber-300",
            )}
          >
            {stepResponsible(step, buddyName, managerName)}
          </span>
          {managerStep && (
            <Badge variant="secondary" className="h-5 gap-1 px-1.5 text-[11px]">
              <UserCheck className="h-3 w-3" />
              {t("onboarding.manager.badge")}
            </Badge>
          )}
          {step.assignee === "buddy" && (
            <Badge variant="secondary" className="h-5 gap-1 px-1.5 text-[11px]">
              <HeartHandshake className="h-3 w-3" />
              {t("onboarding.buddy.badge")}
            </Badge>
          )}
          <span>
            {/^\d{4}-/.test(step.due) ? step.due.split("-").reverse().join("/") : step.due}
          </span>
        </div>
      </div>
      {!readOnly && (
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={step.assignee === "buddy"}
            title={t("onboarding.buddy.toggleTitle")}
            aria-label={
              step.assignee === "buddy"
                ? t("onboarding.buddy.unassignStep")
                : t("onboarding.buddy.assignStep")
            }
            onClick={onToggleBuddy}
          >
            <HeartHandshake />
            <span className="hidden sm:inline">
              {step.assignee === "buddy"
                ? t("onboarding.buddy.unassignStep")
                : t("onboarding.buddy.assignStep")}
            </span>
          </Button>
          <Button variant="ghost" size="sm" onClick={onEdit}>
            <Pencil />
            {t("onboarding.step.edit")}
          </Button>
          <Button variant="ghost" size="sm" onClick={onHide}>
            {hidden ? (
              <>
                <Eye />
                {t("onboarding.step.show")}
              </>
            ) : (
              <>
                <EyeOff />
                {t("onboarding.step.hide")}
              </>
            )}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("onboarding.step.delete", { title: step.title })}
            title={t("onboarding.step.deleteTitle")}
            onClick={onDelete}
          >
            <Trash2 />
          </Button>
        </div>
      )}
    </li>
  );
}
function PhaseCard({
  phase,
  buddyName,
  managerName,
  hiddenIds,
  onToggle,
  onHideStep,
  onUnhideStep,
  onHidePhase,
  onNew,
  onEdit,
  onDelete,
  onReorder,
  onDeletePhase,
  onToggleBuddy,
  readOnly,
}: {
  phase: OnbPhase;
  buddyName: string | null;
  /** The hire's direct manager (leader steps); null when the hire has none. */
  managerName: string | null;
  onToggleBuddy: (id: number) => void;
  readOnly?: boolean;
  hiddenIds: Set<number>;
  onToggle: (phase: string, id: number) => void;
  onHideStep: (id: number) => void;
  onUnhideStep: (id: number) => void;
  onHidePhase: () => void;
  onNew: () => void;
  onEdit: (step: OnbStep) => void;
  onDelete: (step: OnbStep) => void;
  onReorder: (source: number, target: number) => void;
  onDeletePhase: () => void;
}) {
  const { t } = useT();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const [askDelete, setAskDelete] = useState(false);
  // Hidden tasks are shown and restored inside their own phase.
  const [showHidden, setShowHidden] = useState(false);
  const hiddenHere = phase.steps.filter((s) => hiddenIds.has(s.id)).length;
  const steps = phase.steps.filter((s) => showHidden || !hiddenIds.has(s.id));
  const done = phase.steps.filter((s) => s.done).length;
  return (
    <section className="border-t border-border py-5" aria-label={phase.title}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg">{phase.title}</h3>
          <p className="text-sm text-muted-foreground">{phase.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">
            {t("onboarding.phase.completed", { done, total: phase.steps.length })}
          </Badge>
          {!readOnly && (
            <>
              <Button variant="outline" onClick={onNew}>
                <Plus />
                {t("onboarding.phase.newTask")}
              </Button>
              <Button variant="ghost" onClick={onHidePhase}>
                <EyeOff />
                {t("onboarding.phase.hide")}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("onboarding.phase.delete")}
                onClick={() => setAskDelete(true)}
              >
                <Trash2 />
              </Button>
            </>
          )}
        </div>
      </div>
      <Progress
        className="mt-3"
        value={phase.steps.length ? (done / phase.steps.length) * 100 : 0}
      />
      {/* fixed id per phase: prevents dnd-kit's auto-generated ids from differing between SSR and client. */}
      <DndContext
        id={`onb-dnd-${phase.id}`}
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => {
          if (over) onReorder(Number(active.id), Number(over.id));
        }}
      >
        <SortableContext items={steps.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          <ul className="mt-4 space-y-2">
            {steps.map((step, i) => (
              <StepRow
                key={step.id}
                step={step}
                buddyName={buddyName}
                managerName={managerName}
                hidden={hiddenIds.has(step.id)}
                readOnly={readOnly}
                onToggle={() => onToggle(phase.id, step.id)}
                onToggleBuddy={() => onToggleBuddy(step.id)}
                onHide={() =>
                  hiddenIds.has(step.id) ? onUnhideStep(step.id) : onHideStep(step.id)
                }
                onEdit={() => onEdit(step)}
                onDelete={() => onDelete(step)}
                onMoveUp={i > 0 ? () => onReorder(step.id, steps[i - 1].id) : undefined}
                onMoveDown={
                  i < steps.length - 1 ? () => onReorder(step.id, steps[i + 1].id) : undefined
                }
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {hiddenHere > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-2 gap-1.5 text-muted-foreground"
          onClick={() => setShowHidden((v) => !v)}
        >
          {showHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          {showHidden
            ? t("onboarding.phase.collapseHidden")
            : t("onboarding.phase.showHidden", { count: hiddenHere })}
        </Button>
      )}
      <Dialog open={askDelete} onOpenChange={setAskDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("onboarding.phase.deleteConfirm")}</DialogTitle>
          </DialogHeader>
          <p>{phase.title}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAskDelete(false)}>
              {t("onboarding.phase.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setAskDelete(false);
                onDeletePhase();
              }}
            >
              {t("onboarding.phase.confirmDelete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

type HireCard = {
  id: string;
  name: string;
  role: string;
  area: string;
  /** ISO hire date, used for the default checklist. */
  joinedIso: string;
  /** dd/mm/yyyy, as shown on screen. */
  joined: string;
  /** The hire's leader (never offered as buddy, B20 decision 24). */
  managerId: string | null;
  progress: number;
  stepsDone: number;
  stepsTotal: number;
  nextAction: string;
  owner: string;
  initials: string;
  /** PL-02: the hire date arrived and nobody started the onboarding. */
  notStarted: boolean;
  /** PL-01 / PL-02: start or finish button (null without onboarding edit). */
  lifecycle: OnboardingLifecycleButton | null;
};

/** PL-01 / PL-02: "Iniciar onboarding" / "Finalizar onboarding" (disabled before the first day). */
function LifecycleButton({
  hire,
  onLifecycle,
  className,
}: {
  hire: HireCard;
  onLifecycle: (hire: HireCard) => void;
  className?: string;
}) {
  const { t } = useT();
  if (!hire.lifecycle) return null;
  const start = hire.lifecycle === "start";
  const later = hire.lifecycle === "finishLater";
  const button = (cls?: string) => (
    <Button
      variant="outline"
      className={cn("gap-1.5", cls)}
      disabled={later}
      onClick={(e) => {
        e.stopPropagation();
        onLifecycle(hire);
      }}
    >
      {start ? <Rocket className="h-4 w-4" /> : <Flag className="h-4 w-4" />}
      {start ? t("onboarding.lifecycle.start") : t("onboarding.lifecycle.finish")}
    </Button>
  );
  if (!later) return button(className);
  // Why it is disabled, as visible text (a tooltip has no hover on touch screens).
  return (
    <div className={cn("space-y-1", className)}>
      {button(className?.includes("w-full") ? "w-full" : undefined)}
      <p className="text-center text-xs text-muted-foreground">
        {t("onboarding.lifecycle.finishLater", { date: hire.joined })}
      </p>
    </div>
  );
}

function CollaboratorsInProgress({
  selected,
  onSelect,
  hires,
  onLifecycle,
}: {
  selected: string;
  onSelect: (id: string) => void;
  hires: HireCard[];
  onLifecycle: (hire: HireCard) => void;
}) {
  const { t } = useT();
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-primary" />
          <h3 className="text-lg font-semibold">{t("onboarding.hires.title")}</h3>
        </div>
        <Badge variant="secondary">{t("onboarding.hires.count", { count: hires.length })}</Badge>
      </div>
      <div className="mt-4 -mx-1 overflow-x-auto pb-3 [scrollbar-color:theme(colors.primary/40)_transparent] [scrollbar-width:thin]">
        <div className="flex gap-4 px-1 min-w-full">
          {hires.length === 0 && (
            <p className="py-6 text-sm text-muted-foreground">{t("onboarding.hires.empty")}</p>
          )}
          {hires.map((p) => {
            const active = p.id === selected;
            return (
              <div
                key={p.id}
                onClick={() => onSelect(p.id)}
                className={cn(
                  "shrink-0 w-[300px] text-left rounded-2xl border p-4 transition-all hover:shadow-md",
                  active ? "border-primary ring-2 ring-primary/20 bg-primary/5" : "border-border",
                )}
              >
                <div className="flex items-center gap-3">
                  <div className="grid h-12 w-12 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                    {p.initials}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{p.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {p.role} · {p.area}
                    </p>
                  </div>
                </div>
                {p.notStarted && (
                  <Badge
                    variant="outline"
                    className="mt-3 border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
                  >
                    {t("onboarding.hires.notStarted")}
                  </Badge>
                )}
                <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                  <span>{t("onboarding.hires.joined", { date: p.joined })}</span>
                  <span className="font-semibold text-foreground">{p.progress}%</span>
                </div>
                <Progress value={p.progress} className="mt-1.5" />
                <p className="mt-2 text-xs text-muted-foreground">
                  {t("onboarding.hires.stepsDone", { done: p.stepsDone, total: p.stepsTotal })}
                </p>
                <div className="mt-3 rounded-lg bg-muted/50 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {t("onboarding.hires.nextAction")}
                  </p>
                  <p className="mt-0.5 text-sm font-medium line-clamp-2">{p.nextAction}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {t("onboarding.hires.owner", { owner: p.owner })}
                  </p>
                </div>
                <Button
                  className="mt-3 w-full"
                  variant={active ? "default" : "outline"}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(p.id);
                  }}
                >
                  {t("onboarding.hires.view")}
                </Button>
                <LifecycleButton hire={p} onLifecycle={onLifecycle} className="mt-2 w-full" />
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}

function Onboarding() {
  const { t } = useT();
  const access = useModuleAccess();
  // Without onboarding access the checklist queries would 403; show the notice instead.
  if (access.onboarding === "none") {
    return (
      <div className="space-y-8">
        <PageTitle>{t("onboarding.pageTitle")}</PageTitle>
        <Card className="p-6 text-sm text-muted-foreground">
          {t("shell.noModuleAccess", { module: t("shell.nav.onboarding") })}
        </Card>
      </div>
    );
  }
  return (
    <OnboardingContent
      canEdit={access.onboarding === "edit"}
      canIssueLink={access.onboarding === "edit" || access.payroll === "edit"}
      canSeePortalAccess={access.records !== "none"}
    />
  );
}

const SAVE_DEBOUNCE_MS = 600;

function OnboardingContent({
  canEdit,
  canIssueLink,
  canSeePortalAccess,
}: {
  canEdit: boolean;
  canIssueLink: boolean;
  /** Records view: who has a portal account (hint on the person picker). */
  canSeePortalAccess: boolean;
}) {
  const { t } = useT();
  const model = usePayrollModel();
  const today = model.today;
  const { orgId } = useActiveOrg();
  const actions = usePeopleActions();
  const queryClient = useQueryClient();
  // Same query as useChecklists (deduped); used for its loading / error state.
  const checklistsQuery = useQuery(checklistsQueryOptions(orgId, "onboarding"));
  const checklists = useChecklists("onboarding");
  const saveChecklist = useChecklistSaver("onboarding");
  // PL-07: new checklists come from the company template (or the default in its language).
  // Part of "ready": a late template must never let an edit save the built-in default instead.
  const templateQuery = useQuery(checklistTemplateQueryOptions(orgId, "onboarding"));
  const companyTemplate = templateQuery.data?.template;
  const checklistsReady = checklistsQuery.data !== undefined && templateQuery.data !== undefined;
  const checklistFromTemplate = (joinedIso: string) => checklistFor(joinedIso, companyTemplate);

  // Onboarding list (design rule 1.6): stage onboarding or upcoming hire.
  const rawHires = useMemo(
    () =>
      model.all.filter(inOnboardingList).map((p) => ({
        id: p.id,
        stage: p.stage,
        notStarted: onboardingNotStarted(p, today),
        name: p.name,
        role: p.role,
        area: p.dept,
        joinedIso: p.joined,
        joined: p.joined.split("-").reverse().join("/"),
        managerId: p.managerId,
        progress: 0,
        stepsDone: 0,
        stepsTotal: 0,
        nextAction: "",
        owner: p.lead,
        initials: p.name
          .split(" ")
          .map((w) => w[0])
          .slice(0, 2)
          .join(""),
      })),
    [model.all, today],
  );
  const [loadedId, setLoadedId] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [hiddenPhases, setHiddenPhases] = useState<Set<string>>(new Set());
  const [taskModal, setTaskModal] = useState<{ phase: string; step?: OnbStep } | null>(null);
  const [taskForm, setTaskForm] = useState({
    title: "",
    area: "",
    personId: "",
    person: "",
    due: "",
  });
  const [deleteTask, setDeleteTask] = useState<{ phase: string; step: OnbStep } | null>(null);
  const [newPhase, setNewPhase] = useState(false);
  const [phaseName, setPhaseName] = useState("");
  const [phases, setPhases] = useState<OnbPhase[]>([]);
  const [selectedHire, setSelectedHire] = useState("");
  const [hiddenIds, setHiddenIds] = useState<Set<number>>(new Set());
  const [linkDialogFor, setLinkDialogFor] = useState<string | null>(null);
  const [finishFor, setFinishFor] = useState<FinishOnboardingTarget | null>(null);
  const [startFor, setStartFor] = useState<LifecycleTarget | null>(null);
  const checklistRef = useRef<HTMLDivElement | null>(null);

  const { person: targetPerson } = Route.useSearch();
  const navigate = Route.useNavigate();
  // A link to someone who is not in the list (e.g. an active employee, from the profile): say
  // so and select nobody, instead of silently showing the first hire's checklist.
  const target = resolveListTarget(rawHires, selectedHire, targetPerson);
  const targetMissing = target.missing;
  const currentId = target.current?.id ?? "";

  // ---- Checklist persistence -------------------------------------------------------------
  // Only user edits are saved (never the load itself), debounced, one save at a time, with the
  // version that was loaded for that person (optimistic concurrency on the server).
  const dirty = useRef(false);
  const versions = useRef<Record<string, number>>({});
  const generations = useRef<Record<string, number>>({});
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const pendingSave = useRef<{ id: string; state: ChecklistState } | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const currentIdRef = useRef(currentId);
  currentIdRef.current = currentId;
  const checklistsRef = useRef(checklists);
  checklistsRef.current = checklists;

  /** Saved checklist of one person as it is in the query cache right now. */
  const cachedChecklist = (employeeId: string) =>
    queryClient
      .getQueryData(checklistsQueryOptions(orgId, "onboarding").queryKey)
      ?.items.find((i) => i.employeeId === employeeId);

  /**
   * Queues a save. `state` may be a function, evaluated when the save runs, so edits of a
   * person who is not on screen build on the latest saved state (the saver updates the cache).
   */
  const enqueueSave = (
    employeeId: string,
    state: ChecklistState | ((saved: ChecklistRow | undefined) => ChecklistState),
  ) => {
    if (!employeeId || !canEdit) return;
    const generation = generations.current[employeeId] ?? 0;
    saveQueue.current = saveQueue.current.then(async () => {
      // A stale_version reload happened after this edit was queued: drop it.
      if ((generations.current[employeeId] ?? 0) !== generation) return;
      const saved = cachedChecklist(employeeId);
      const expected = versions.current[employeeId] ?? saved?.version ?? 0;
      try {
        const next = typeof state === "function" ? state(saved) : state;
        versions.current[employeeId] = await saveChecklist(employeeId, next, expected);
      } catch (error) {
        // useChecklistSaver already showed the toast (and refetched on stale_version).
        if (peopleErrorCode(error) !== "stale_version") return;
        generations.current[employeeId] = generation + 1;
        delete versions.current[employeeId];
        if (employeeId === currentIdRef.current) {
          dirty.current = false;
          pendingSave.current = null;
          clearTimeout(saveTimer.current);
          setReloadKey((k) => k + 1);
        }
      }
    });
  };
  const flushSave = () => {
    clearTimeout(saveTimer.current);
    const pending = pendingSave.current;
    pendingSave.current = null;
    if (pending) enqueueSave(pending.id, pending.state);
  };
  const flushRef = useRef(flushSave);
  flushRef.current = flushSave;
  useEffect(() => () => flushRef.current(), []);

  /** Wraps a local edit of the selected person's checklist so it gets saved. */
  const edit = (apply: () => void) => {
    if (!canEdit) return;
    dirty.current = true;
    apply();
  };

  // Load the selected person's checklist once the saved ones are known. Keyed on the person
  // (not on the query data) so background refetches never overwrite edits in progress.
  useEffect(() => {
    flushRef.current();
    dirty.current = false;
    if (!checklistsReady || !currentId) {
      setLoadedId("");
      return;
    }
    const saved = checklistsRef.current[currentId];
    const hire = rawHires.find((h) => h.id === currentId);
    setPhases(saved?.state.phases ?? checklistFromTemplate(hire?.joinedIso ?? today));
    setHiddenIds(new Set(saved?.state.hiddenStepIds ?? []));
    setHiddenPhases(new Set(saved?.state.hiddenPhaseIds ?? []));
    versions.current[currentId] = saved?.version ?? 0;
    setLoadedId(currentId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId, checklistsReady, reloadKey]);

  useEffect(() => {
    if (!dirty.current || !canEdit || !currentId || loadedId !== currentId) return;
    dirty.current = false;
    pendingSave.current = {
      id: currentId,
      state: { phases, hiddenStepIds: [...hiddenIds], hiddenPhaseIds: [...hiddenPhases] },
    };
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => flushRef.current(), SAVE_DEBOUNCE_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phases, hiddenIds, hiddenPhases]);
  // ----------------------------------------------------------------------------------------

  /** Saves the checklist as shown (still the template), so its tasks reach «Mis pendientes». */
  const saveTemplateNow = () => {
    if (!canEdit || !currentId || loadedId !== currentId) return;
    clearTimeout(saveTimer.current);
    pendingSave.current = null;
    enqueueSave(currentId, {
      phases,
      hiddenStepIds: [...hiddenIds],
      hiddenPhaseIds: [...hiddenPhases],
    });
  };

  const toggle = (phaseId: string, stepId: number) =>
    edit(() =>
      setPhases((ps) =>
        ps.map((p) =>
          p.id === phaseId
            ? { ...p, steps: p.steps.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s)) }
            : p,
        ),
      ),
    );

  const toggleBuddyStep = (stepId: number) =>
    edit(() =>
      setPhases((ps) =>
        ps.map((p) => ({
          ...p,
          steps: p.steps.map((s) =>
            s.id === stepId ? { ...s, assignee: s.assignee === "buddy" ? null : "buddy" } : s,
          ),
        })),
      ),
    );

  const hideStep = (id: number) =>
    edit(() =>
      setHiddenIds((s) => {
        const n = new Set(s);
        n.add(id);
        return n;
      }),
    );
  const unhideStep = (id: number) =>
    edit(() =>
      setHiddenIds((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      }),
    );

  const setStepDone = (stepId: number, value: boolean) =>
    edit(() =>
      setPhases((ps) =>
        ps.map((p) => ({
          ...p,
          steps: p.steps.map((s) => (s.id === stepId ? { ...s, done: value } : s)),
        })),
      ),
    );

  // Live referentes of every hire (same query as the panel): referente steps show their name.
  const buddyOverview = useBuddyOverview();
  const buddyOf = (hireId: string) => buddyNameFor(buddyOverview.data?.buddies, hireId);
  // Direct manager of every hire: "Líder de área" steps go to them (portal and mail).
  const managerOf = (hireId: string): string | null => {
    const managerId = rawHires.find((h) => h.id === hireId)?.managerId;
    const manager = managerId ? model.all.find((p) => p.id === managerId) : undefined;
    // Same as the database (private.onboarding_hire_manager): only an active or onboarding manager.
    return manager && (manager.stage === "active" || manager.stage === "onboarding")
      ? manager.name
      : null;
  };

  const phasesFor = (hireId: string, joinedIso: string) =>
    hireId === currentId && loadedId === currentId
      ? phases
      : (checklists[hireId]?.state.phases ?? checklistFromTemplate(joinedIso));

  const hires: HireCard[] = rawHires.map((h) => {
    const c = checklistStats(phasesFor(h.id, h.joinedIso));
    return {
      ...h,
      lifecycle: onboardingLifecycleButton(h, today, canEdit),
      progress: c.progress,
      stepsDone: c.done,
      stepsTotal: c.total,
      nextAction: c.next?.title ?? t("onboarding.hires.checklistDone"),
      owner: c.next ? stepResponsible(c.next, buddyOf(h.id), managerOf(h.id)) : h.owner,
    };
  });

  // Pending tasks of all employees in onboarding, not just the selected one.
  const pendingRows = checklistsReady
    ? pendingAcross(
        rawHires.map((h) => ({
          id: h.id,
          name: h.name,
          phases: phasesFor(h.id, h.joinedIso),
          buddyName: buddyOf(h.id),
          managerName: managerOf(h.id),
        })),
        today,
      )
    : [];
  const pendingTasks = pendingRows.map((r) => r.task);
  const pendingDoneIds = pendingRows.filter((r) => r.done).map((r) => r.task.id);
  const completeTask = (taskId: number) => {
    if (!canEdit) return;
    const row = pendingRows.find((r) => r.task.id === taskId);
    if (!row) return;
    if (row.personId === currentId) {
      setStepDone(row.stepId, true);
      return;
    }
    const joinedIso = rawHires.find((h) => h.id === row.personId)?.joinedIso ?? today;
    enqueueSave(row.personId, (saved) => ({
      phases: markStepDone(saved?.state.phases ?? checklistFromTemplate(joinedIso), row.stepId),
      hiddenStepIds: saved?.state.hiddenStepIds ?? [],
      hiddenPhaseIds: saved?.state.hiddenPhaseIds ?? [],
    }));
  };

  const currentHire = hires.find((h) => h.id === currentId);

  /** Steps still pending for one person, with the edits on screen for the selected one. */
  const pendingFor = (hireId: string, joinedIso: string) =>
    hireId === currentId && loadedId === currentId
      ? pendingStepCount(phases, [...hiddenIds], [...hiddenPhases])
      : pendingStepCount(
          phasesFor(hireId, joinedIso),
          checklists[hireId]?.state.hiddenStepIds ?? [],
          checklists[hireId]?.state.hiddenPhaseIds ?? [],
        );

  /** PL-01 / PL-02: the card and checklist-header lifecycle button. */
  const onLifecycle = (hire: HireCard) => {
    if (hire.lifecycle === "start") {
      setStartFor({
        kind: "onb",
        person: { id: hire.id, name: hire.name, joined: hire.joinedIso, personalEmail: "" },
      });
    } else if (hire.lifecycle === "finish") {
      setFinishFor({ id: hire.id, name: hire.name, pending: pendingFor(hire.id, hire.joinedIso) });
    }
  };

  const finishOnboarding = async (target: FinishOnboardingTarget) => {
    // Save pending checklist edits first: the person leaves this list once active.
    flushSave();
    await saveQueue.current;
    try {
      await actions.completeOnboarding({ id: target.id, name: target.name });
    } catch (e) {
      const code = e instanceof PeopleActionError ? e.code : peopleErrorCode(e);
      toast.error(t(`people.errors.${code}`));
      // Someone else already finished or cancelled it: show the current list and close.
      if (isStaleLifecycleError(code)) {
        void queryClient.invalidateQueries({ queryKey: peopleKeys.all(orgId) });
        return true;
      }
      return false;
    }
    const after = selectionAfterFinish(rawHires, target.id, currentId, targetPerson);
    if (after.select !== null) setSelectedHire(after.select);
    if (after.clearLink)
      void navigate({ search: (s) => ({ ...s, person: undefined }), replace: true });
    toast.success(t("onboarding.finish.done", { name: target.name }));
    return true;
  };

  const selectAndScroll = (id: string) => {
    setSelectedHire(id);
    setTimeout(
      () => checklistRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      60,
    );
  };
  useEffect(() => {
    // New links pass the employee id; old links passed the name.
    const hit =
      targetPerson &&
      (rawHires.find((h) => h.id === targetPerson) ??
        rawHires.find((h) => h.name === targetPerson));
    if (hit) selectAndScroll(hit.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetPerson, rawHires.length]);

  const in7Days = addDays(today, 7);
  const stats = [
    {
      label: t("onboarding.stats.inProgress"),
      value: String(hires.length),
      Icon: UserSearch,
      tone: "violet" as const,
      help: t("onboarding.stats.inProgressHelp"),
    },
    {
      label: t("onboarding.stats.upcoming7"),
      value: String(model.upcoming.filter((p) => p.joined <= in7Days).length),
      Icon: CalIcon,
      tone: "turq" as const,
    },
    {
      label: t("onboarding.stats.completionRate"),
      value: `${hires.length ? Math.round(hires.reduce((sum, h) => sum + h.progress, 0) / hires.length) : 0}%`,
      Icon: CheckCircle2,
      tone: "yellow" as const,
    },
  ];

  // Responsible area: the company's departments (plus a legacy free-text value); person: the
  // people who are not exited, the chosen area's first.
  const catalog = useOrgCatalog();
  const areaChoices = useMemo(() => areaOptions(catalog.departments), [catalog.departments]);
  // Who can open «Mis pendientes» (live portal account); only with Records view.
  const portalAccess = usePortalAccess(orgId, undefined, canEdit && canSeePortalAccess);
  const noPortalLabel = t("onboarding.taskDialog.personNoPortal");
  const peopleChoices = useMemo(
    () =>
      personOptions(
        model.all.filter((p) => p.lifecycle !== "Baja"),
        taskForm.area,
        portalAccess.data
          ? {
              withAccess: new Set(
                portalAccess.data.filter((a) => a.account).map((a) => a.employeeId),
              ),
              label: noPortalLabel,
            }
          : null,
      ),
    [model.all, taskForm.area, portalAccess.data, noPortalLabel],
  );
  // The area reaches someone in the portal only when it names a department (same rule as the DB).
  const areaReachesNoOne =
    !!taskForm.area.trim() &&
    !taskForm.personId &&
    !areaMatchesDepartment(taskForm.area, catalog.departments);
  // "Líder de área" (no person): goes to the hire's direct manager, not to an area.
  const currentManager = managerOf(currentId);
  const leaderTask = isLeaderArea(taskForm.area) && !taskForm.personId && !taskForm.person;
  const openTask = (phase: string, step?: OnbStep) => {
    setTaskModal({ phase, step });
    setTaskForm({
      title: step?.title ?? "",
      area: step?.area ?? step?.owner ?? "",
      personId: step?.personId ?? "",
      person: step?.person ?? "",
      due: step?.due && /^\d{4}-/.test(step.due) ? step.due : today,
    });
  };
  const saveTask = () => {
    if (!taskModal) return;
    if (!validTask(taskForm)) {
      toast.error(t("onboarding.taskDialog.invalid"));
      return;
    }
    const area = taskForm.area.trim();
    const picked = taskForm.personId
      ? model.all.find((p) => p.id === taskForm.personId)
      : undefined;
    // A picked person keeps their id (portal "Mis pendientes"); an older free-text name stays
    // as text only.
    const person = (picked?.name ?? taskForm.person).trim();
    const { personId: _previousId, ...rest } = taskModal.step ?? {};
    const step: OnbStep = {
      ...rest,
      id: taskModal.step?.id ?? Date.now(),
      title: taskForm.title.trim(),
      owner: person ? `${area} · ${person}` : area,
      area,
      person,
      ...(picked ? { personId: picked.id } : {}),
      due: taskForm.due,
      done: taskModal.step?.done ?? false,
    };
    edit(() =>
      setPhases((ps) =>
        ps.map((p) =>
          p.id === taskModal.phase
            ? {
                ...p,
                steps: taskModal.step
                  ? p.steps.map((s) => (s.id === step.id ? step : s))
                  : [...p.steps, step],
              }
            : p,
        ),
      ),
    );
    setTaskModal(null);
    toast.success(
      taskModal.step ? t("onboarding.taskDialog.updated") : t("onboarding.taskDialog.created"),
    );
  };

  const checklistBody = () => {
    if (!checklistsReady) {
      if (checklistsQuery.isError || templateQuery.isError) {
        return (
          <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-sm text-muted-foreground">{t("onboarding.checklist.loadError")}</p>
            <Button
              variant="outline"
              onClick={() => {
                if (checklistsQuery.isError) void checklistsQuery.refetch();
                if (templateQuery.isError) void templateQuery.refetch();
              }}
            >
              {t("onboarding.checklist.retry")}
            </Button>
          </Card>
        );
      }
      return <p className="text-sm text-muted-foreground">{t("onboarding.checklist.loading")}</p>;
    }
    if (!currentHire) {
      return (
        <p className="text-sm text-muted-foreground">{t("onboarding.checklist.selectHire")}</p>
      );
    }
    if (loadedId !== currentId) {
      return <p className="text-sm text-muted-foreground">{t("onboarding.checklist.loading")}</p>;
    }
    // Leader steps go to the hire's direct manager: without one they reach nobody (DB rule).
    const leaderStepsWithoutManager =
      !managerOf(currentId) &&
      phases.some(
        (p) =>
          !hiddenPhases.has(p.id) &&
          p.steps.some((s) => !s.done && !hiddenIds.has(s.id) && isManagerStep(s)),
      );
    return (
      <>
        {leaderStepsWithoutManager && (
          <p
            role="status"
            className="mb-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200"
          >
            {t("onboarding.manager.missing", { name: currentHire.name })}
          </p>
        )}
        {phases
          .filter((p) => !hiddenPhases.has(p.id))
          .map((p) => (
            <PhaseCard
              key={p.id}
              phase={p}
              buddyName={buddyOf(currentId)}
              managerName={managerOf(currentId)}
              hiddenIds={hiddenIds}
              readOnly={!canEdit}
              onToggle={toggle}
              onToggleBuddy={toggleBuddyStep}
              onHideStep={hideStep}
              onUnhideStep={unhideStep}
              onHidePhase={() => edit(() => setHiddenPhases((ids) => new Set([...ids, p.id])))}
              onNew={() => openTask(p.id)}
              onEdit={(step) => openTask(p.id, step)}
              onDelete={(step) => setDeleteTask({ phase: p.id, step })}
              onReorder={(source, target) =>
                edit(() =>
                  setPhases((ps) =>
                    ps.map((x) =>
                      x.id === p.id ? { ...x, steps: reorderTask(x.steps, source, target) } : x,
                    ),
                  ),
                )
              }
              onDeletePhase={() => edit(() => setPhases((ps) => ps.filter((x) => x.id !== p.id)))}
            />
          ))}
      </>
    );
  };

  return (
    <TooltipProvider delayDuration={100}>
      <div className="space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageTitle>{t("onboarding.pageTitle")}</PageTitle>
          <div className="flex flex-wrap items-center gap-2">
            <ModuleSettingsButton group="onboarding" section="onboardingChecklist" />
            {/* B20: onboarding health panel. */}
            <Button asChild variant="outline">
              <Link to="/dashboard/onboarding-health">{t("onboardingHealth.openButton")}</Link>
            </Button>
          </div>
        </div>

        {targetMissing && (
          <p
            role="status"
            className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground"
          >
            {t("onboarding.notInList")}
          </p>
        )}

        {/* KPIs */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stats.map((k) => {
            const tones = {
              violet: { bg: "#A9C9EE", color: VIOLET },
              turq: { bg: "#A9C9EE", color: TURQ },
              yellow: { bg: "#E8FD65", color: "#3A1747" },
            };
            const tone = tones[k.tone];
            return (
              <Card key={k.label} className="p-5">
                <div className="flex items-center gap-3">
                  <div
                    className="grid h-11 w-11 place-items-center rounded-xl"
                    style={{ background: tone.bg, color: tone.color }}
                  >
                    <k.Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs uppercase tracking-wider text-muted-foreground">
                        {k.label}
                      </p>
                      {k.help && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              aria-label={t("onboarding.stats.moreInfo")}
                              className="text-muted-foreground hover:text-foreground"
                            >
                              <HelpCircle className="h-3.5 w-3.5" />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="max-w-xs">
                            {k.help}
                          </TooltipContent>
                        </Tooltip>
                      )}
                    </div>
                    <p className="mt-1 text-3xl font-black tracking-tight">{k.value}</p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>

        <CollaboratorsInProgress
          hires={hires}
          selected={currentHire?.id ?? ""}
          onSelect={selectAndScroll}
          onLifecycle={onLifecycle}
        />

        <BuddyAssignmentsList
          hires={hires}
          selectedId={currentHire?.id ?? ""}
          onSelect={selectAndScroll}
        />

        {/* Checklist */}
        <div ref={checklistRef} className="space-y-4 scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">
                {t("onboarding.checklist.title")}
              </h2>
              <p className="text-xs text-muted-foreground">{t("onboarding.checklist.subtitle")}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={currentId} onValueChange={setSelectedHire}>
                <SelectTrigger className="w-full sm:w-[260px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {hires.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} · {p.role}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {canIssueLink && (
                <Button
                  variant="outline"
                  disabled={!currentHire}
                  onClick={() => currentHire && setLinkDialogFor(currentHire.id)}
                >
                  <Link2 />
                  {t("onboarding.checklist.preboardingLink")}
                </Button>
              )}
              {canEdit && (
                <Button
                  variant="outline"
                  className="gap-1.5"
                  disabled={!currentHire || loadedId !== currentId}
                  onClick={() => setNewPhase(true)}
                >
                  <Layers className="h-4 w-4" /> {t("onboarding.checklist.newPhase")}
                </Button>
              )}
              {canEdit && hiddenPhases.size > 0 && (
                <Button variant="outline" onClick={() => edit(() => setHiddenPhases(new Set()))}>
                  <Eye />
                  {t("onboarding.checklist.unhidePhases", { count: hiddenPhases.size })}
                </Button>
              )}
            </div>
          </div>

          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">
                  {currentHire?.name ?? t("onboarding.checklist.noHire")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {currentHire?.role} ·{" "}
                  {t("onboarding.checklist.joined", { date: currentHire?.joined ?? "" })}
                </p>
                {currentHire?.notStarted && (
                  <Badge
                    variant="outline"
                    className="mt-2 border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
                  >
                    {t("onboarding.hires.notStarted")}
                  </Badge>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">
                  {t("onboarding.checklist.showing", {
                    name: currentHire?.name.split(" ")[0] ?? "",
                  })}
                </Badge>
                {currentHire && loadedId === currentId && (
                  <LifecycleButton hire={currentHire} onLifecycle={onLifecycle} />
                )}
              </div>
            </div>
            {canEdit && currentHire && loadedId === currentId && !checklists[currentId] && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed p-3">
                <p className="max-w-prose text-xs text-muted-foreground">
                  {t("onboarding.checklist.notSavedNote")}
                </p>
                <Button size="sm" variant="outline" onClick={saveTemplateNow}>
                  {t("onboarding.checklist.saveNow")}
                </Button>
              </div>
            )}
          </Card>

          {currentHire && (
            <BuddyPanel
              key={currentHire.id}
              employeeId={currentHire.id}
              hireName={currentHire.name}
              managerId={currentHire.managerId}
              canEdit={canEdit}
              buddyStepCount={
                loadedId === currentId
                  ? phases.flatMap((x) => x.steps).filter((s) => s.assignee === "buddy").length
                  : 0
              }
            />
          )}

          {checklistBody()}
        </div>

        {linkDialogFor && (
          <PreboardingLinkDialog
            employeeId={linkDialogFor}
            onClose={() => setLinkDialogFor(null)}
          />
        )}

        <FinishOnboardingDialog
          target={finishFor}
          onClose={() => setFinishFor(null)}
          onConfirm={finishOnboarding}
        />
        <LifecycleActionDialog target={startFor} onClose={() => setStartFor(null)} />

        <Dialog open={!!taskModal} onOpenChange={(v) => !v && setTaskModal(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {taskModal?.step
                  ? t("onboarding.taskDialog.editTitle")
                  : t("onboarding.taskDialog.newTitle")}
              </DialogTitle>
            </DialogHeader>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                saveTask();
              }}
            >
              <div>
                <Label htmlFor="task-name" required>
                  {t("onboarding.taskDialog.name")}
                </Label>
                <Input
                  id="task-name"
                  required
                  maxLength={200}
                  value={taskForm.title}
                  onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label id="task-area-label" htmlFor="task-area" required>
                  {t("onboarding.taskDialog.area")}
                </Label>
                <Combobox
                  id="task-area"
                  ariaLabelledBy="task-area-label"
                  value={taskForm.area}
                  options={areaChoices}
                  onChange={(area) => setTaskForm({ ...taskForm, area })}
                  placeholder={t("onboarding.taskDialog.areaPlaceholder")}
                  searchPlaceholder={t("onboarding.taskDialog.areaSearch")}
                  emptyText={t("onboarding.taskDialog.areaEmpty")}
                  allowCustom
                />
                {leaderTask ? (
                  <p
                    className={cn(
                      "text-xs",
                      currentManager
                        ? "text-muted-foreground"
                        : "text-amber-700 dark:text-amber-300",
                    )}
                  >
                    {currentManager
                      ? t("onboarding.taskDialog.areaManager", { name: currentManager })
                      : t("onboarding.taskDialog.areaManagerMissing")}
                  </p>
                ) : (
                  areaReachesNoOne &&
                  !taskForm.person && (
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                      {t("onboarding.taskDialog.areaNoMatch")}
                    </p>
                  )
                )}
              </div>
              <div className="space-y-1">
                <Label id="task-person-label" htmlFor="task-person">
                  {t("onboarding.taskDialog.person")}
                </Label>
                <Combobox
                  id="task-person"
                  ariaLabelledBy="task-person-label"
                  value={taskForm.personId || (taskForm.person ? `name:${taskForm.person}` : "")}
                  currentLabel={taskForm.person}
                  options={peopleChoices}
                  onChange={(personId, option) =>
                    setTaskForm({
                      ...taskForm,
                      // The legacy free-text name ("name:…") has no id.
                      personId: option && !personId.startsWith("name:") ? personId : "",
                      person: option?.label ?? "",
                    })
                  }
                  placeholder={t("onboarding.taskDialog.personPlaceholder")}
                  searchPlaceholder={t("onboarding.taskDialog.personSearch")}
                  emptyText={t("onboarding.taskDialog.personEmpty")}
                  clearable
                  clearLabel={t("onboarding.taskDialog.clearPerson")}
                />
                {taskForm.person && !taskForm.personId ? (
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    {t("onboarding.taskDialog.personTyped")}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {leaderTask
                      ? t("onboarding.taskDialog.personHintLeader")
                      : t("onboarding.taskDialog.personHint")}
                  </p>
                )}
              </div>
              <div>
                <Label htmlFor="task-deadline" required>
                  {t("onboarding.taskDialog.deadline")}
                </Label>
                <Input
                  id="task-deadline"
                  required
                  type="date"
                  value={taskForm.due}
                  onChange={(e) => setTaskForm({ ...taskForm, due: e.target.value })}
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setTaskModal(null)}>
                  {t("onboarding.taskDialog.cancel")}
                </Button>
                <Button type="submit">
                  {taskModal?.step
                    ? t("onboarding.taskDialog.saveChanges")
                    : t("onboarding.taskDialog.create")}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
        <Dialog open={!!deleteTask} onOpenChange={(v) => !v && setDeleteTask(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("onboarding.deleteTask.title")}</DialogTitle>
            </DialogHeader>
            <p>{deleteTask?.step.title}</p>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDeleteTask(null)}>
                {t("onboarding.deleteTask.cancel")}
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  if (!deleteTask) return;
                  edit(() =>
                    setPhases((ps) =>
                      ps.map((p) =>
                        p.id === deleteTask.phase
                          ? { ...p, steps: p.steps.filter((s) => s.id !== deleteTask.step.id) }
                          : p,
                      ),
                    ),
                  );
                  setDeleteTask(null);
                  toast.success(t("onboarding.deleteTask.deleted"));
                }}
              >
                {t("onboarding.deleteTask.confirm")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Dialog open={newPhase} onOpenChange={setNewPhase}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("onboarding.phaseDialog.title")}</DialogTitle>
            </DialogHeader>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (!phaseName.trim()) return;
                const title = phaseName.trim();
                edit(() =>
                  setPhases((ps) => [
                    ...ps,
                    { id: `phase-${Date.now()}`, title, subtitle: "", steps: [] },
                  ]),
                );
                setPhaseName("");
                setNewPhase(false);
              }}
            >
              <div className="space-y-1">
                <Label htmlFor="phase-name" required>
                  {t("onboarding.phaseDialog.name")}
                </Label>
                <Input
                  id="phase-name"
                  autoFocus
                  maxLength={120}
                  value={phaseName}
                  onChange={(e) => setPhaseName(e.target.value)}
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setNewPhase(false)}>
                  {t("onboarding.phaseDialog.cancel")}
                </Button>
                <Button type="submit" disabled={!phaseName.trim()}>
                  {t("onboarding.phaseDialog.create")}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
        {/* Pending: Today / Tomorrow / Next 7 days. */}
        <PendingTasks
          title={t("onboarding.pending.title")}
          tasks={pendingTasks}
          doneIds={pendingDoneIds}
          onComplete={completeTask}
          readOnly={!canEdit}
        />
      </div>
    </TooltipProvider>
  );
}
