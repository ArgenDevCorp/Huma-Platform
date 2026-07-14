import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  UserPlus, CheckCircle2, Calendar as CalIcon,
  Clock, User, Zap, Paperclip, ClipboardList, MoreHorizontal,
  ListChecks, Pencil, ArrowUp, ArrowDown, GripVertical, UserSearch,
  HelpCircle, EyeOff, Eye, Plus, Layers,
} from "lucide-react";
import {
  onboardingPhases, onboardingCandidates, onboardingNext7Days,
  newHiresInProgress, type OnbStep, type OnbPhase, type Next7Task,
} from "@/lib/sample-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dashboard/onboarding")({ component: Onboarding });

const VIOLET = "#6e1b87";
const TURQ = "#17afb7";

function StepRow({
  step, onToggle, canUp, canDown, onUp, onDown, onHide,
}: {
  step: OnbStep; onToggle: (id: number) => void;
  canUp: boolean; canDown: boolean;
  onUp: () => void; onDown: () => void; onHide: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 transition-shadow hover:shadow-sm">
      <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground" />
      <Checkbox checked={step.done} onCheckedChange={() => onToggle(step.id)} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm font-medium", step.done && "text-muted-foreground line-through")}>{step.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1"><User className="h-3 w-3" /> {step.owner}</span>
          <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {step.due}</span>
          {step.automation && (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-primary">
              <Zap className="h-3 w-3" /> {step.automation}
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="sm" className="gap-1.5 text-xs"><User className="h-3.5 w-3.5" />Asignar</Button>
        <Button variant="ghost" size="sm" className="gap-1.5 text-xs"><Paperclip className="h-3.5 w-3.5" />Adjuntar</Button>
        <Button variant="ghost" size="sm" className="gap-1.5 text-xs"><Pencil className="h-3.5 w-3.5" />Editar</Button>
        <Button variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={onHide} title="Ocultar tarea">
          <EyeOff className="h-3.5 w-3.5" />Ocultar
        </Button>
        <Button variant="ghost" size="icon" className="h-7 w-7" disabled={!canUp} onClick={onUp} aria-label="Subir tarea">
          <ArrowUp className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" className="h-7 w-7" disabled={!canDown} onClick={onDown} aria-label="Bajar tarea">
          <ArrowDown className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" className="h-7 w-7"><MoreHorizontal className="h-4 w-4" /></Button>
      </div>
    </li>
  );
}

function PhaseCard({
  phase, index, total, hiddenIds, showHidden,
  onToggle, onMoveStep, onMovePhaseUp, onMovePhaseDown, onHideStep,
}: {
  phase: OnbPhase;
  index: number;
  total: number;
  hiddenIds: Set<number>;
  showHidden: boolean;
  onToggle: (phaseId: string, stepId: number) => void;
  onMoveStep: (phaseId: string, stepIdx: number, dir: -1 | 1) => void;
  onMovePhaseUp: () => void;
  onMovePhaseDown: () => void;
  onHideStep: (id: number) => void;
}) {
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
          <div className="rounded-full px-3 py-1 text-xs font-semibold text-white" style={{ background: VIOLET }}>
            {done}/{phase.steps.length} completados
          </div>
          <Button variant="ghost" size="icon" className="h-8 w-8" disabled={index === 0} onClick={onMovePhaseUp} aria-label="Subir fase">
            <ArrowUp className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" disabled={index === total - 1} onClick={onMovePhaseDown} aria-label="Bajar fase">
            <ArrowDown className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <div className="mt-4">
        <Progress value={pct} />
      </div>
      <ul className="mt-4 space-y-2">
        {visibleSteps.map((s, i) => (
          <StepRow
            key={s.id}
            step={s}
            onToggle={(id) => onToggle(phase.id, id)}
            canUp={i > 0}
            canDown={i < visibleSteps.length - 1}
            onUp={() => onMoveStep(phase.id, phase.steps.indexOf(s), -1)}
            onDown={() => onMoveStep(phase.id, phase.steps.indexOf(s), 1)}
            onHide={() => onHideStep(s.id)}
          />
        ))}
      </ul>
    </Card>
  );
}

function CollaboratorsInProgress({
  selected, onSelect,
}: { selected: string; onSelect: (id: string) => void }) {
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-primary" />
          <h3 className="text-lg font-semibold">Colaboradores en proceso de onboarding</h3>
        </div>
        <Badge variant="secondary">{newHiresInProgress.length} en onboarding</Badge>
      </div>
      <div className="mt-4 -mx-1 overflow-x-auto pb-3 [scrollbar-color:theme(colors.primary/40)_transparent] [scrollbar-width:thin]">
        <div className="flex gap-4 px-1 min-w-full">
          {newHiresInProgress.map((p) => {
            const active = p.id === selected;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelect(p.id)}
                className={cn(
                  "shrink-0 w-[300px] text-left rounded-2xl border p-4 transition-all hover:shadow-md",
                  active ? "border-primary ring-2 ring-primary/20 bg-primary/5" : "border-border",
                )}
              >
                <div className="flex items-center gap-3">
                  <div
                    className="grid h-12 w-12 place-items-center rounded-full text-sm font-bold text-white"
                    style={{ background: VIOLET }}
                  >
                    {p.initials}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{p.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{p.role} · {p.area}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                  <span>Ingreso: {p.joined}</span>
                  <span className="font-semibold text-foreground">{p.progress}%</span>
                </div>
                <Progress value={p.progress} className="mt-1.5" />
                <p className="mt-2 text-xs text-muted-foreground">{p.stepsDone} de {p.stepsTotal} pasos completados</p>
                <div className="mt-3 rounded-lg bg-muted/50 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Próxima acción</p>
                  <p className="mt-0.5 text-sm font-medium line-clamp-2">{p.nextAction}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">Responsable: {p.owner}</p>
                </div>
                <Button
                  className="mt-3 w-full"
                  variant={active ? "default" : "outline"}
                  onClick={(e) => { e.stopPropagation(); onSelect(p.id); }}
                >
                  Ver onboarding
                </Button>
              </button>
            );
          })}
        </div>
      </div>
    </Card>
  );
}

function Next7DaysRow({ a }: { a: Next7Task }) {
  const isPend = a.status === "Pendiente";
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 transition-shadow hover:shadow-sm">
      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
        <CheckCircle2 className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{a.title}</p>
        <p className="truncate text-xs text-muted-foreground">{a.person} · {a.when} · Responsable: {a.owner}</p>
      </div>
      <Badge
        variant="secondary"
        className={cn(
          "gap-1 text-[11px]",
          isPend ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700",
        )}
      >
        <span className={cn("h-1.5 w-1.5 rounded-full", isPend ? "bg-rose-500" : "bg-emerald-500")} />
        {isPend ? "Pendiente" : "Programado"}
      </Badge>
      <Button size="sm" className="gap-1.5">
        <CheckCircle2 className="h-3.5 w-3.5" /> Completar tarea
      </Button>
    </li>
  );
}

function Onboarding() {
  const [phases, setPhases] = useState<OnbPhase[]>(onboardingPhases);
  const [selectedHire, setSelectedHire] = useState(newHiresInProgress[0].id);
  const [hiddenIds, setHiddenIds] = useState<Set<number>>(new Set());
  const [showHidden, setShowHidden] = useState(false);
  const checklistRef = useRef<HTMLDivElement | null>(null);

  const toggle = (phaseId: string, stepId: number) =>
    setPhases((ps) => ps.map((p) => p.id === phaseId
      ? { ...p, steps: p.steps.map((s) => s.id === stepId ? { ...s, done: !s.done } : s) }
      : p));

  const moveStep = (phaseId: string, i: number, dir: -1 | 1) =>
    setPhases((ps) => ps.map((p) => {
      if (p.id !== phaseId) return p;
      const j = i + dir;
      if (j < 0 || j >= p.steps.length) return p;
      const steps = [...p.steps];
      [steps[i], steps[j]] = [steps[j], steps[i]];
      return { ...p, steps };
    }));

  const movePhase = (i: number, dir: -1 | 1) =>
    setPhases((ps) => {
      const j = i + dir;
      if (j < 0 || j >= ps.length) return ps;
      const next = [...ps];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const hideStep = (id: number) =>
    setHiddenIds((s) => { const n = new Set(s); n.add(id); return n; });

  const selectAndScroll = (id: string) => {
    setSelectedHire(id);
    setTimeout(() => checklistRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };

  const stats = useMemo(() => ([
    {
      label: "Candidatos en proceso",
      value: String(onboardingCandidates.length),
      Icon: UserSearch,
      tone: "violet" as const,
      help: "Personas que ya aceptaron la propuesta laboral y firmaron el contrato, pero aún no comenzaron a trabajar.",
    },
    { label: "Ingresos próximos 7 días", value: "2", Icon: CalIcon, tone: "turq" as const },
    { label: "Tasa de finalización", value: "78%", Icon: CheckCircle2, tone: "yellow" as const },
  ]), []);

  const currentHire = newHiresInProgress.find((h) => h.id === selectedHire)!;
  const hiddenCount = hiddenIds.size;

  return (
    <TooltipProvider delayDuration={100}>
      <div className="space-y-8">
        <h1 className="text-4xl font-black uppercase tracking-tight">ONBOARDING</h1>

        {/* KPIs */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stats.map((k) => {
            const tones = {
              violet: { bg: "#ebdcf5", color: VIOLET },
              turq:   { bg: "#e6f6f7", color: TURQ },
              yellow: { bg: "#fdf3c4", color: "#b78b1b" },
            };
            const t = tones[k.tone];
            return (
              <Card key={k.label} className="p-5">
                <div className="flex items-center gap-3">
                  <div className="grid h-11 w-11 place-items-center rounded-xl" style={{ background: t.bg, color: t.color }}>
                    <k.Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs uppercase tracking-wider text-muted-foreground">{k.label}</p>
                      {k.help && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button type="button" aria-label="Más información" className="text-muted-foreground hover:text-foreground">
                              <HelpCircle className="h-3.5 w-3.5" />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="max-w-xs">{k.help}</TooltipContent>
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

        <CollaboratorsInProgress selected={selectedHire} onSelect={selectAndScroll} />

        {/* Checklist */}
        <div ref={checklistRef} className="space-y-4 scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Checklist de incorporación</h2>
              <p className="text-xs text-muted-foreground">Personalizá el flujo por fases y tareas según tu empresa.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={selectedHire} onValueChange={setSelectedHire}>
                <SelectTrigger className="w-[260px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {newHiresInProgress.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.name} · {p.role}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {hiddenCount > 0 && (
                <Button variant="ghost" className="gap-1.5" onClick={() => setShowHidden((v) => !v)}>
                  <Eye className="h-4 w-4" /> {showHidden ? "Ocultar tareas ocultas" : `Ver ocultas (${hiddenCount})`}
                </Button>
              )}
              <Button variant="outline" className="gap-1.5">
                <Layers className="h-4 w-4" /> Nueva fase
              </Button>
              <Button variant="outline" className="gap-1.5">
                <Plus className="h-4 w-4" /> Nueva tarea
              </Button>
            </div>
          </div>

          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">{currentHire.name}</p>
                <p className="text-xs text-muted-foreground">{currentHire.role} · Ingreso {currentHire.joined}</p>
              </div>
              <Badge variant="secondary">Mostrando el proceso de {currentHire.name.split(" ")[0]}</Badge>
            </div>
          </Card>

          {phases.map((p, i) => (
            <PhaseCard
              key={p.id}
              phase={p}
              index={i}
              total={phases.length}
              hiddenIds={hiddenIds}
              showHidden={showHidden}
              onToggle={toggle}
              onMoveStep={moveStep}
              onMovePhaseUp={() => movePhase(i, -1)}
              onMovePhaseDown={() => movePhase(i, 1)}
              onHideStep={hideStep}
            />
          ))}
        </div>

        {/* Tareas próximos 7 días */}
        <Card className="p-6">
          <div className="flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-primary" />
            <h3 className="text-lg font-semibold">Pendientes de Onboarding</h3>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Próximos 7 días</p>
          <ul className="mt-4 space-y-2">
            {onboardingNext7Days.map((a) => <Next7DaysRow key={a.id} a={a} />)}
          </ul>
        </Card>
      </div>
    </TooltipProvider>
  );
}
