import { createFileRoute } from "@tanstack/react-router";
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
  EyeOff,
  Eye,
  Plus,
  Layers,
  Trash2,
} from "lucide-react";
import {
  onboardingPhases,
  onboardingNext7Days,
  newHiresInProgress,
  type OnbStep,
  type OnbPhase,
} from "@/lib/sample-data";
import { cn } from "@/lib/utils";
import { PendingTasks } from "@/components/pending-tasks";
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
import { peopleStore, usePeopleStore } from "@/lib/people-store";
import { payrollModel } from "@/lib/payroll-model";
import {
  checklistFor,
  checklistStats,
  pendingAcross,
  markStepDone,
  validTask,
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
  hidden,
  onToggle,
  onHide,
  onEdit,
  onDelete,
  onMoveUp,
  onMoveDown,
}: {
  step: OnbStep;
  hidden?: boolean;
  onToggle: () => void;
  onHide: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}) {
  const { t } = useT();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: step.id,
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
      <Checkbox
        aria-label={t("onboarding.step.complete", { title: step.title })}
        checked={step.done}
        onCheckedChange={onToggle}
      />
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm font-medium", step.done && "line-through text-muted-foreground")}>
          {step.title}
        </p>
        <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
          <span>{step.owner}</span>
          <span>
            {/^\d{4}-/.test(step.due) ? step.due.split("-").reverse().join("/") : step.due}
          </span>
        </div>
      </div>
      <div className="flex gap-1">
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
    </li>
  );
}
function PhaseCard({
  phase,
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
}: {
  phase: OnbPhase;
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
                hidden={hiddenIds.has(step.id)}
                onToggle={() => onToggle(phase.id, step.id)}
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

function CollaboratorsInProgress({
  selected,
  onSelect,
  hires,
}: {
  selected: string;
  onSelect: (id: string) => void;
  hires: typeof newHiresInProgress;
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
  const store = usePeopleStore();
  const model = useMemo(() => payrollModel(store, new Date().toLocaleDateString("sv-SE")), [store]);
  const rawHires = model.all
    .filter(
      (p) =>
        (store.overrides[p.id] ?? store.overrides[p.name]) === "onboarding" ||
        p.lifecycle === "Próximo ingreso",
    )
    .map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      area: p.dept,
      joined: p.joined.split("-").reverse().join("/"),
      progress: 0,
      stepsDone: 0,
      stepsTotal: 0,
      nextAction: t("onboarding.hires.startChecklist"),
      owner: p.lead,
      initials: p.name
        .split(" ")
        .map((w) => w[0])
        .slice(0, 2)
        .join(""),
    }));
  const [checklists, setChecklists] = useState<
    Record<string, { phases: OnbPhase[]; tasks: number[]; hiddenPhases: string[] }>
  >({});
  const [checklistsReady, setChecklistsReady] = useState(false);
  const [loadedId, setLoadedId] = useState("");
  const [hiddenPhases, setHiddenPhases] = useState<Set<string>>(new Set());
  const [taskModal, setTaskModal] = useState<{ phase: string; step?: OnbStep } | null>(null);
  const [taskForm, setTaskForm] = useState({ title: "", area: "", person: "", due: "" });
  const [deleteTask, setDeleteTask] = useState<{ phase: string; step: OnbStep } | null>(null);
  const [newPhase, setNewPhase] = useState(false);
  const [phaseName, setPhaseName] = useState("");
  const [phases, setPhases] = useState<OnbPhase[]>(onboardingPhases);
  const [selectedHire, setSelectedHire] = useState("");
  const [hiddenIds, setHiddenIds] = useState<Set<number>>(new Set());
  const checklistRef = useRef<HTMLDivElement | null>(null);

  const toggle = (phaseId: string, stepId: number) =>
    setPhases((ps) =>
      ps.map((p) =>
        p.id === phaseId
          ? { ...p, steps: p.steps.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s)) }
          : p,
      ),
    );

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

  const setStepDone = (stepId: number, value: boolean) =>
    setPhases((ps) =>
      ps.map((p) => ({
        ...p,
        steps: p.steps.map((s) => (s.id === stepId ? { ...s, done: value } : s)),
      })),
    );

  const findStepDone = (stepId: number) => {
    for (const p of phases) {
      const step = p.steps.find((s) => s.id === stepId);
      if (step) return step.done;
    }
    return false;
  };

  const currentId = rawHires.find((h) => h.id === selectedHire)?.id ?? rawHires[0]?.id ?? "";
  const savedChecklist = checklists[currentId];
  const hires = rawHires.map((h) => {
    const c = checklistStats(
      checklists[h.id]?.phases ?? checklistFor(h.joined.split("/").reverse().join("-")),
    );
    return {
      ...h,
      progress: c.progress,
      stepsDone: c.done,
      stepsTotal: c.total,
      nextAction: c.next?.title ?? t("onboarding.hires.checklistDone"),
      owner: c.next?.owner ?? h.owner,
    };
  });
  type SavedChecklist = { phases: OnbPhase[]; tasks: number[]; hiddenPhases: string[] };
  const persistChecklist = (hireId: string, checklist: SavedChecklist) =>
    setChecklists((all) => {
      const next = { ...all, [hireId]: checklist };
      try {
        localStorage.setItem("huma-onboarding-checklists", JSON.stringify(next));
      } catch {
        /* storage unavailable: kept in memory */
      }
      return next;
    });
  const phasesFor = (hireId: string, joined: string) =>
    hireId === currentId
      ? phases
      : (checklists[hireId]?.phases ?? checklistFor(joined.split("/").reverse().join("-")));

  // Pending tasks of all employees in onboarding, not just the selected one.
  const pendingRows = pendingAcross(
    rawHires.map((h) => ({ id: h.id, name: h.name, phases: phasesFor(h.id, h.joined) })),
    new Date().toLocaleDateString("sv-SE"),
  );
  const pendingTasks = pendingRows.map((r) => r.task);
  const pendingDoneIds = pendingRows.filter((r) => r.done).map((r) => r.task.id);
  const completeTask = (taskId: number) => {
    const row = pendingRows.find((r) => r.task.id === taskId);
    if (!row) return;
    if (row.personId === currentId) {
      setStepDone(row.stepId, true);
      return;
    }
    const hire = rawHires.find((h) => h.id === row.personId);
    const saved = checklists[row.personId];
    persistChecklist(row.personId, {
      phases: markStepDone(phasesFor(row.personId, hire?.joined ?? ""), row.stepId),
      tasks: saved?.tasks ?? [],
      hiddenPhases: saved?.hiddenPhases ?? [],
    });
  };

  const generatePreboardingLink = () => {
    if (!currentHire) return;
    const token = peopleStore.preboardingLink(currentHire);
    const url = `${window.location.origin}/preboarding/${token}`;
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).catch(() => {});
    toast.success(t("onboarding.checklist.preboardingCopied"), { description: url });
  };

  const selectAndScroll = (id: string) => {
    setSelectedHire(id);
    setTimeout(
      () => checklistRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      60,
    );
  };
  const { person: targetPerson } = Route.useSearch();
  useEffect(() => {
    const hit = targetPerson && rawHires.find((h) => h.name === targetPerson);
    if (hit) selectAndScroll(hit.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetPerson, rawHires.length]);

  const stats = useMemo(
    () => [
      {
        label: t("onboarding.stats.inProgress"),
        value: String(hires.length),
        Icon: UserSearch,
        tone: "violet" as const,
        help: t("onboarding.stats.inProgressHelp"),
      },
      {
        label: t("onboarding.stats.upcoming7"),
        value: String(
          model.upcoming.filter(
            (p) => p.joined <= new Date(Date.now() + 7 * 86400000).toLocaleDateString("sv-SE"),
          ).length,
        ),
        Icon: CalIcon,
        tone: "turq" as const,
      },
      {
        label: t("onboarding.stats.completionRate"),
        value: `${hires.length ? Math.round(hires.reduce((sum, h) => sum + h.progress, 0) / hires.length) : 0}%`,
        Icon: CheckCircle2,
        tone: "yellow" as const,
      },
    ],
    [hires, model.upcoming, t],
  );

  const currentHire = hires.find((h) => h.id === selectedHire) ?? hires[0];
  const areas = Array.from(new Set(model.all.map((p) => p.dept))).sort();
  const openTask = (phase: string, step?: OnbStep) => {
    setTaskModal({ phase, step });
    setTaskForm({
      title: step?.title ?? "",
      area: step?.area ?? step?.owner ?? "",
      person: step?.person ?? "",
      due:
        step?.due && /^\d{4}-/.test(step.due) ? step.due : new Date().toLocaleDateString("sv-SE"),
    });
  };
  const saveTask = () => {
    if (!taskModal) return;
    if (!validTask(taskForm)) {
      toast.error(t("onboarding.taskDialog.invalid"));
      return;
    }
    const step: OnbStep = {
      ...taskModal.step,
      id: taskModal.step?.id ?? Date.now(),
      title: taskForm.title.trim(),
      owner: taskForm.person.trim() ? `${taskForm.area} · ${taskForm.person}` : taskForm.area,
      area: taskForm.area,
      person: taskForm.person,
      due: taskForm.due,
      done: taskModal.step?.done ?? false,
    };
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
    );
    setTaskModal(null);
    toast.success(
      taskModal.step ? t("onboarding.taskDialog.updated") : t("onboarding.taskDialog.created"),
    );
  };
  useEffect(() => {
    try {
      const raw = localStorage.getItem("huma-onboarding-checklists");
      if (raw) setChecklists(JSON.parse(raw));
    } catch {}
    setChecklistsReady(true);
  }, []);
  useEffect(() => {
    const hire = rawHires.find((h) => h.id === currentId);
    setPhases(
      savedChecklist?.phases ??
        checklistFor(
          hire?.joined.split("/").reverse().join("-") ?? new Date().toLocaleDateString("sv-SE"),
        ),
    );
    setHiddenIds(new Set(savedChecklist?.tasks ?? []));
    setHiddenPhases(new Set(savedChecklist?.hiddenPhases ?? []));
    setLoadedId(checklistsReady ? currentId : "");
  }, [currentId, checklistsReady]);
  useEffect(() => {
    // Only save when the phases on screen already belong to the current employee;
    // otherwise the default checklist would overwrite the saved one on reload or when switching person.
    if (!checklistsReady || !currentId || loadedId !== currentId) return;
    persistChecklist(currentId, { phases, tasks: [...hiddenIds], hiddenPhases: [...hiddenPhases] });
  }, [phases, hiddenIds, hiddenPhases, loadedId]);

  return (
    <TooltipProvider delayDuration={100}>
      <div className="space-y-8">
        <PageTitle>{t("onboarding.pageTitle")}</PageTitle>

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
              <Button variant="outline" disabled={!currentHire} onClick={generatePreboardingLink}>
                <Link2 />
                {t("onboarding.checklist.preboardingLink")}
              </Button>
              <Button variant="outline" className="gap-1.5" onClick={() => setNewPhase(true)}>
                <Layers className="h-4 w-4" /> {t("onboarding.checklist.newPhase")}
              </Button>
              {hiddenPhases.size > 0 && (
                <Button variant="outline" onClick={() => setHiddenPhases(new Set())}>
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
              </div>
              <Badge variant="secondary">
                {t("onboarding.checklist.showing", { name: currentHire?.name.split(" ")[0] ?? "" })}
              </Badge>
            </div>
          </Card>

          {phases
            .filter((p) => !hiddenPhases.has(p.id))
            .map((p) => (
              <PhaseCard
                key={p.id}
                phase={p}
                hiddenIds={hiddenIds}
                onToggle={toggle}
                onHideStep={hideStep}
                onUnhideStep={unhideStep}
                onHidePhase={() => setHiddenPhases((ids) => new Set([...ids, p.id]))}
                onNew={() => openTask(p.id)}
                onEdit={(step) => openTask(p.id, step)}
                onDelete={(step) => setDeleteTask({ phase: p.id, step })}
                onReorder={(source, target) =>
                  setPhases((ps) =>
                    ps.map((x) =>
                      x.id === p.id ? { ...x, steps: reorderTask(x.steps, source, target) } : x,
                    ),
                  )
                }
                onDeletePhase={() => setPhases((ps) => ps.filter((x) => x.id !== p.id))}
              />
            ))}
        </div>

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
                <Label htmlFor="task-name">{t("onboarding.taskDialog.name")}</Label>
                <Input
                  id="task-name"
                  required
                  value={taskForm.title}
                  onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="task-area">{t("onboarding.taskDialog.area")}</Label>
                <Input
                  id="task-area"
                  required
                  list="task-areas"
                  value={taskForm.area}
                  onChange={(e) => setTaskForm({ ...taskForm, area: e.target.value, person: "" })}
                />
                <datalist id="task-areas">
                  {areas.map((a) => (
                    <option key={a} value={a} />
                  ))}
                </datalist>
              </div>
              <div>
                <Label htmlFor="task-person">{t("onboarding.taskDialog.person")}</Label>
                <Input
                  id="task-person"
                  list="task-people"
                  value={taskForm.person}
                  onChange={(e) => setTaskForm({ ...taskForm, person: e.target.value })}
                />
                <datalist id="task-people">
                  {model.all
                    .filter((p) =>
                      taskForm.area
                        .split(/[,;/]/)
                        .map((v) => v.trim().toLowerCase())
                        .includes(p.dept.toLowerCase()),
                    )
                    .map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                </datalist>
              </div>
              <div>
                <Label htmlFor="task-deadline">{t("onboarding.taskDialog.deadline")}</Label>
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
                  setPhases((ps) =>
                    ps.map((p) =>
                      p.id === deleteTask.phase
                        ? { ...p, steps: p.steps.filter((s) => s.id !== deleteTask.step.id) }
                        : p,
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
            <Label htmlFor="phase-name">{t("onboarding.phaseDialog.name")}</Label>
            <Input
              id="phase-name"
              value={phaseName}
              onChange={(e) => setPhaseName(e.target.value)}
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => setNewPhase(false)}>
                {t("onboarding.phaseDialog.cancel")}
              </Button>
              <Button
                disabled={!phaseName.trim()}
                onClick={() => {
                  setPhases((ps) => [
                    ...ps,
                    { id: `phase-${Date.now()}`, title: phaseName.trim(), subtitle: "", steps: [] },
                  ]);
                  setPhaseName("");
                  setNewPhase(false);
                }}
              >
                {t("onboarding.phaseDialog.create")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {/* Pending: Today / Tomorrow / Next 7 days */}
        <PendingTasks
          title={t("onboarding.pending.title")}
          tasks={pendingTasks}
          doneIds={pendingDoneIds}
          onComplete={completeTask}
        />
      </div>
    </TooltipProvider>
  );
}
