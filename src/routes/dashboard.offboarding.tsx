import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { validTask } from "@/lib/onboarding-model";
import {
  offboardingPhases,
  offboardingInProgress,
  type OnbStep,
  type OnbPhase,
} from "@/lib/sample-data";
import {
  checklistStats,
  markStepDone,
  offboardingChecklistFor,
  pendingAcross,
} from "@/lib/onboarding-model";
import { cn } from "@/lib/utils";
import { payrollModel } from "@/lib/payroll-model";
import { peopleStore, usePeopleStore } from "@/lib/people-store";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { PendingTasks } from "@/components/pending-tasks";

export const Route = createFileRoute("/dashboard/offboarding")({
  head: () =>
    humaHead(
      "Offboarding",
      "Bajas en curso con su checklist de salida y tareas pendientes por persona.",
    ),
  component: Offboarding,
  validateSearch: (search: Record<string, unknown>): { person?: string } => ({
    person: typeof search.person === "string" ? search.person : undefined,
  }),
});

const CORAL = "#3A1747";
const VIOLET = "#3A1747";
const TURQ = "#3A1747";
const STORAGE_KEY = "huma-offboarding-checklists";
type SavedChecklist = { phases: OnbPhase[]; tasks: number[] };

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
}: {
  step: OnbStep;
  hidden?: boolean;
  onToggle: (id: number) => void;
  canUp: boolean;
  canDown: boolean;
  onUp: () => void;
  onDown: () => void;
  onHide: () => void;
} & StepActions) {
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
        className="shrink-0"
        aria-label={`Completar ${step.title}`}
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
            {/^\d{4}-/.test(step.due) ? step.due.split("-").reverse().join("/") : step.due}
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
          onClick={() => onAssign(step)}
        >
          <User className="h-3.5 w-3.5" />
          Asignar
        </Button>
        <Button variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={() => onEdit(step)}>
          <Pencil className="h-3.5 w-3.5" />
          Editar
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 text-xs"
          onClick={onHide}
          title={hidden ? "Volver a mostrar" : "Ocultar tarea"}
        >
          {hidden ? (
            <>
              <Eye className="h-3.5 w-3.5" />
              Mostrar
            </>
          ) : (
            <>
              <EyeOff className="h-3.5 w-3.5" />
              Ocultar
            </>
          )}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          disabled={!canUp}
          onClick={onUp}
          aria-label="Subir tarea"
        >
          <ArrowUp className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          disabled={!canDown}
          onClick={onDown}
          aria-label="Bajar tarea"
        >
          <ArrowDown className="h-4 w-4" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label={`Más acciones para ${step.title}`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onToggle(step.id)}>
              <CheckCircle2 className="h-4 w-4" />{" "}
              {step.done ? "Marcar como pendiente" : "Marcar como completada"}
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => onDelete(step)}
            >
              <Trash2 className="h-4 w-4" /> Eliminar tarea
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
}: StepActions & {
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
  // Las tareas ocultas se ven y se recuperan dentro de su propia fase.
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
            {done}/{phase.steps.length} completados
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            disabled={index === 0}
            onClick={onMovePhaseUp}
            aria-label="Subir fase"
          >
            <ArrowUp className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            disabled={index === total - 1}
            onClick={onMovePhaseDown}
            aria-label="Bajar fase"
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
            Sin tareas en esta fase. Usá "Nueva tarea" para agregar una.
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
            ? "Esconder tareas ocultas"
            : `Ver ${hiddenHere} ${hiddenHere === 1 ? "tarea oculta" : "tareas ocultas"} de esta fase`}
        </Button>
      )}
    </Card>
  );
}

function PeopleInProgress({
  selected,
  onSelect,
  onCancelExit,
  cancelled,
  people,
}: {
  selected: string;
  onSelect: (id: string) => void;
  onCancelExit: (p: { id: string; name: string }) => void;
  cancelled: string[];
  people: typeof offboardingInProgress;
}) {
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <UserMinus className="h-4 w-4" style={{ color: CORAL }} />
          <h3 className="text-lg font-semibold">Colaboradores en proceso de offboarding</h3>
        </div>
        <Badge variant="secondary">{people.length} en offboarding</Badge>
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
                <span>Último día: {p.lastDay}</span>
                <span className="font-semibold text-foreground">{p.progress}%</span>
              </div>
              <Progress value={p.progress} className="mt-1.5" />
              <p className="mt-2 text-xs text-muted-foreground">
                {p.stepsDone} de {p.stepsTotal} pasos completados
              </p>
              <div className="mt-3 rounded-lg bg-muted/50 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Próxima acción
                </p>
                <p className="mt-0.5 text-sm font-medium">{p.nextAction}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">Responsable: {p.owner}</p>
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
                  Ver offboarding
                </Button>
                {cancelled.includes(p.name) ? (
                  <span className="inline-flex items-center rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    Baja cancelada
                  </span>
                ) : (
                  <Button
                    variant="outline"
                    className="gap-1.5 border-rose-500/40 text-rose-600 hover:bg-rose-500/10 dark:text-rose-300"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCancelExit({ id: p.id, name: p.name });
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Cancelar baja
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
  const store = usePeopleStore();
  const model = useMemo(() => payrollModel(store, new Date().toLocaleDateString("sv-SE")), [store]);
  const leaving = model.leaving.filter(
    (p) => p.lifecycle === "En proceso de baja" || store.startedOffboarding.includes(p.name),
  );
  const [cancelPerson, setCancelPerson] = useState<{ id: string; name: string } | null>(null);

  // Cada persona en offboarding tiene su propio checklist, guardado localmente.
  const [checklists, setChecklists] = useState<Record<string, SavedChecklist>>({});
  const [checklistsReady, setChecklistsReady] = useState(false);
  const [loadedId, setLoadedId] = useState("");
  const [phases, setPhases] = useState<OnbPhase[]>(offboardingPhases);
  const [selectedPerson, setSelectedPerson] = useState("");
  const [hiddenIds, setHiddenIds] = useState<Set<number>>(new Set());
  const currentId = leaving.find((p) => p.id === selectedPerson)?.id ?? leaving[0]?.id ?? "";
  const phasesFor = (id: string, exitDate: string) =>
    id === currentId && loadedId === currentId
      ? phases
      : (checklists[id]?.phases ?? offboardingChecklistFor(exitDate));
  const people = leaving.map((p) => {
    const c = checklistStats(phasesFor(p.id, p.exitDate));
    return {
      id: p.id,
      name: p.name,
      role: p.role,
      area: p.dept,
      lastDay: p.exitDate.split("-").reverse().join("/"),
      progress: c.progress,
      stepsDone: c.done,
      stepsTotal: c.total,
      nextAction: c.next?.title ?? "Checklist completado",
      owner: c.next?.owner ?? p.lead,
      initials: p.name
        .split(" ")
        .map((w) => w[0])
        .slice(0, 2)
        .join(""),
    };
  });
  const persistChecklist = (id: string, checklist: SavedChecklist) =>
    setChecklists((all) => {
      const next = { ...all, [id]: checklist };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* almacenamiento no disponible: se mantiene en memoria */
      }
      return next;
    });
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setChecklists(JSON.parse(raw));
    } catch {
      /* datos guardados ilegibles: se usa el checklist por defecto */
    }
    setChecklistsReady(true);
  }, []);
  useEffect(() => {
    const person = leaving.find((p) => p.id === currentId);
    const saved = checklists[currentId];
    setPhases(
      saved?.phases ??
        offboardingChecklistFor(person?.exitDate ?? new Date().toLocaleDateString("sv-SE")),
    );
    setHiddenIds(new Set(saved?.tasks ?? []));
    setLoadedId(checklistsReady ? currentId : "");
  }, [currentId, checklistsReady]);
  useEffect(() => {
    // Solo guardar cuando las fases en pantalla ya son las de la persona actual.
    if (!checklistsReady || !currentId || loadedId !== currentId) return;
    persistChecklist(currentId, { phases, tasks: [...hiddenIds] });
  }, [phases, hiddenIds, loadedId]);

  const pendingRows = pendingAcross(
    leaving.map((p) => ({ id: p.id, name: p.name, phases: phasesFor(p.id, p.exitDate) })),
    new Date().toLocaleDateString("sv-SE"),
  );
  const completeTask = (taskId: number) => {
    const row = pendingRows.find((r) => r.task.id === taskId);
    if (!row) return;
    if (row.personId === currentId) {
      setPhases((ps) => markStepDone(ps, row.stepId));
      return;
    }
    const person = leaving.find((p) => p.id === row.personId);
    persistChecklist(row.personId, {
      phases: markStepDone(phasesFor(row.personId, person?.exitDate ?? ""), row.stepId),
      tasks: checklists[row.personId]?.tasks ?? [],
    });
  };
  const [cancelledExits, setCancelledExits] = useState<string[]>([]);
  const checklistRef = useRef<HTMLDivElement | null>(null);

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

  // ---- Crear / editar / asignar / eliminar tareas y fases ----
  const today = new Date().toLocaleDateString("sv-SE");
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
      toast.error("Primero creá una fase.");
      return;
    }
    if (!validTask(taskForm)) {
      toast.error("Completá nombre, área y una fecha válida.");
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
      // Misma fase: se reemplaza en su lugar. Otra fase: se mueve al final de la nueva.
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
        taskDialog.mode === "assign" ? `Tarea asignada a ${fields.owner}` : "Tarea actualizada",
      );
    } else {
      const step: OnbStep = { id: Date.now(), done: false, ...fields };
      setPhases((ps) =>
        ps.map((p) => (p.id === taskForm.phaseId ? { ...p, steps: [...p.steps, step] } : p)),
      );
      toast.success("Tarea creada");
    }
    setTaskDialog(null);
  };
  const confirmDeleteStep = () => {
    if (!deleteStep) return;
    setPhases((ps) =>
      ps.map((p) => ({ ...p, steps: p.steps.filter((s) => s.id !== deleteStep.id) })),
    );
    setDeleteStep(null);
    toast.success("Tarea eliminada");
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
    toast.success("Fase creada");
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
  const { person: targetPerson } = Route.useSearch();
  useEffect(() => {
    const hit = targetPerson && leaving.find((p) => p.name === targetPerson);
    if (hit) selectAndScroll(hit.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetPerson, leaving.length]);

  const stats = useMemo(
    () => [
      {
        label: "Bajas en curso",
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
      <PageTitle>OFFBOARDING</PageTitle>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2">
        {stats.map((k) => {
          const tones = {
            coral: { bg: "#FF9EC7", color: CORAL },
            violet: { bg: "#A9C9EE", color: VIOLET },
            turq: { bg: "#A9C9EE", color: TURQ },
          };
          const t = tones[k.tone];
          return (
            <Card key={k.label} className="p-5">
              <div className="flex items-center gap-3">
                <div
                  className="grid h-11 w-11 place-items-center rounded-xl"
                  style={{ background: t.bg, color: t.color }}
                >
                  <k.Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">
                    {k.label}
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
        cancelled={cancelledExits}
        onCancelExit={(p) => {
          const person = model.all.find((x) => x.id === p.id);
          if (person?.lifecycle === "En proceso de baja") setCancelPerson(p);
          else toast.info("La baja ya se concretó. Reactivá al colaborador desde Nómina.");
        }}
      />

      <Dialog open={!!cancelPerson} onOpenChange={(v) => !v && setCancelPerson(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancelar baja</DialogTitle>
          </DialogHeader>
          <p>¿Deseás cancelar la baja de {cancelPerson?.name}?</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelPerson(null)}>
              Volver
            </Button>
            <Button
              onClick={() => {
                if (!cancelPerson) return;
                peopleStore.cancelExit(cancelPerson);
                setCancelPerson(null);
                toast.success("Baja cancelada");
              }}
            >
              Sí, cancelar baja
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {people.length === 0 && <p className="text-muted-foreground">No hay bajas en curso.</p>}
      {/* Checklist */}
      <div ref={checklistRef} className={cn("space-y-4 scroll-mt-24", !current && "hidden")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Checklist de offboarding</h2>
            <p className="text-xs text-muted-foreground">
              Personalizá el flujo por fases y tareas según tu empresa.
            </p>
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
            <Button variant="outline" className="gap-1.5" onClick={() => setPhaseDialog(true)}>
              <Layers className="h-4 w-4" /> Nueva fase
            </Button>
            <Button variant="outline" className="gap-1.5" onClick={() => openTask("new")}>
              <Plus className="h-4 w-4" /> Nueva tarea
            </Button>
          </div>
        </div>

        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold">{current?.name}</p>
              <p className="text-xs text-muted-foreground">
                {current?.role} · Último día: {current?.lastDay}
              </p>
            </div>
            <Badge variant="secondary">Mostrando el proceso de {current?.name.split(" ")[0]}</Badge>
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
            {...stepActions}
          />
        ))}
      </div>

      <Dialog open={!!taskDialog} onOpenChange={(v) => !v && setTaskDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {taskDialog?.mode === "new"
                ? "Nueva tarea"
                : taskDialog?.mode === "assign"
                  ? "Asignar tarea"
                  : "Editar tarea"}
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
                  <Label htmlFor="off-task-phase">Fase</Label>
                  <Select
                    value={taskForm.phaseId}
                    onValueChange={(v) => setTaskForm({ ...taskForm, phaseId: v })}
                  >
                    <SelectTrigger id="off-task-phase" className="mt-1">
                      <SelectValue placeholder="Elegí una fase" />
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
                  <Label htmlFor="off-task-name">Nombre de la tarea</Label>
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
              <Label htmlFor="off-task-area">Área responsable</Label>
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
                Persona responsable{taskDialog?.mode === "assign" ? "" : " (opcional)"}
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
                <Label htmlFor="off-task-due">Fecha límite</Label>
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
                Cancelar
              </Button>
              <Button type="submit">
                {taskDialog?.mode === "new"
                  ? "Crear tarea"
                  : taskDialog?.mode === "assign"
                    ? "Asignar"
                    : "Guardar cambios"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={phaseDialog} onOpenChange={setPhaseDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nueva fase</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              savePhase();
            }}
          >
            <div>
              <Label htmlFor="off-phase-name">Nombre de la fase</Label>
              <Input
                id="off-phase-name"
                className="mt-1"
                required
                placeholder="Ej. Fase 4 · Seguimiento"
                value={phaseForm.title}
                onChange={(e) => setPhaseForm({ ...phaseForm, title: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="off-phase-sub">Descripción (opcional)</Label>
              <Input
                id="off-phase-sub"
                className="mt-1"
                value={phaseForm.subtitle}
                onChange={(e) => setPhaseForm({ ...phaseForm, subtitle: e.target.value })}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPhaseDialog(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={!phaseForm.title.trim()}>
                Crear fase
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteStep} onOpenChange={(v) => !v && setDeleteStep(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Eliminar esta tarea?</DialogTitle>
          </DialogHeader>
          <p className="text-sm">{deleteStep?.title}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteStep(null)}>
              No, cancelar
            </Button>
            <Button variant="destructive" onClick={confirmDeleteStep}>
              Sí, eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Pendientes: Hoy / Mañana / Próximos 7 días */}
      <PendingTasks
        title="Pendientes de Offboarding"
        tasks={pendingRows.map((r) => r.task)}
        doneIds={pendingRows.filter((r) => r.done).map((r) => r.task.id)}
        onComplete={completeTask}
        accent="bg-rose-500/12 text-rose-600 dark:text-rose-300"
      />
    </div>
  );
}
