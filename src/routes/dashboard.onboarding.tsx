import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  UserPlus, Users, CheckCircle2, Calendar as CalIcon,
  Clock, User, Zap, Paperclip, ClipboardList, MoreHorizontal,
  ListChecks, Pencil, ArrowUp, ArrowDown, GripVertical, UserSearch,
} from "lucide-react";
import {
  onboardingPhases, pendingActions, onboardingCandidates,
  newHiresInProgress, type OnbStep, type OnbPhase, type PendingAction,
} from "@/lib/sample-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dashboard/onboarding")({ component: Onboarding });

const VIOLET = "#6e1b87";

function StepRow({
  step, onToggle, canUp, canDown, onUp, onDown,
}: {
  step: OnbStep; onToggle: (id: number) => void;
  canUp: boolean; canDown: boolean;
  onUp: () => void; onDown: () => void;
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
  phase, index, total, onToggle, onMoveStep, onMovePhaseUp, onMovePhaseDown,
}: {
  phase: OnbPhase;
  index: number;
  total: number;
  onToggle: (phaseId: string, stepId: number) => void;
  onMoveStep: (phaseId: string, stepIdx: number, dir: -1 | 1) => void;
  onMovePhaseUp: () => void;
  onMovePhaseDown: () => void;
}) {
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
        {phase.steps.map((s, i) => (
          <StepRow
            key={s.id}
            step={s}
            onToggle={(id) => onToggle(phase.id, id)}
            canUp={i > 0}
            canDown={i < phase.steps.length - 1}
            onUp={() => onMoveStep(phase.id, i, -1)}
            onDown={() => onMoveStep(phase.id, i, 1)}
          />
        ))}
      </ul>
    </Card>
  );
}

function NewHiresInProgress() {
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-primary" />
          <h3 className="text-lg font-semibold">Nuevos ingresos en proceso</h3>
        </div>
        <Badge variant="secondary">{newHiresInProgress.length} en onboarding</Badge>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {newHiresInProgress.map((p) => (
          <div key={p.id} className="rounded-2xl border border-border p-4 transition-shadow hover:shadow-md">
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
              <p className="mt-0.5 text-sm font-medium">{p.nextAction}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">Responsable: {p.owner}</p>
            </div>
            <Button className="mt-3 w-full" variant="outline">Ver onboarding</Button>
          </div>
        ))}
      </div>
    </Card>
  );
}

function ActionRow({ a }: { a: PendingAction }) {
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 transition-shadow hover:shadow-sm">
      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
        <CheckCircle2 className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{a.type}</p>
        <p className="truncate text-xs text-muted-foreground">{a.person} · {a.when} · Responsable: {a.owner}</p>
      </div>
      <Badge
        variant="secondary"
        className={cn(
          "text-[11px]",
          a.status === "Pendiente" && "bg-amber-100 text-amber-800",
          a.status === "Programada" && "bg-violet-100 text-violet-800",
          a.status === "En curso" && "bg-cyan-100 text-cyan-800",
        )}
      >
        {a.status}
      </Badge>
      <div className="flex gap-1.5">
        <Button variant="outline" size="sm">Completar</Button>
        <Button variant="ghost" size="sm">Reprogramar</Button>
      </div>
    </li>
  );
}

function PendingActionsSection() {
  const buckets: { key: PendingAction["bucket"]; title: string }[] = [
    { key: "today", title: "Para hoy" },
    { key: "week", title: "Próximos 7 días" },
    { key: "scheduled", title: "Programadas" },
  ];
  return (
    <Card className="p-6">
      <div className="flex items-center gap-2">
        <ListChecks className="h-4 w-4 text-primary" />
        <h3 className="text-lg font-semibold">Acciones pendientes</h3>
      </div>
      <div className="mt-4 space-y-6">
        {buckets.map((b) => {
          const items = pendingActions.filter((a) => a.bucket === b.key);
          return (
            <div key={b.key}>
              <div className="mb-2 flex items-center gap-2">
                <h4 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{b.title}</h4>
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{items.length}</span>
              </div>
              <ul className="space-y-2">
                {items.map((a) => <ActionRow key={a.id} a={a} />)}
              </ul>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function Onboarding() {
  const [phases, setPhases] = useState<OnbPhase[]>(onboardingPhases);
  const [selectedHire, setSelectedHire] = useState(newHiresInProgress[0].id);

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

  const stats = [
    { label: "Candidatos en proceso", value: String(onboardingCandidates.length), Icon: UserSearch },
    { label: "Ingresos próximos 7 días", value: "2", Icon: CalIcon },
    { label: "En proceso de onboarding", value: String(newHiresInProgress.length), Icon: UserPlus },
    { label: "Nómina activa", value: "286", Icon: Users },
    { label: "Tasa de finalización", value: "78%", Icon: CheckCircle2 },
    { label: "Tiempo promedio", value: "14 días", Icon: Clock },
  ];

  const currentHire = newHiresInProgress.find((h) => h.id === selectedHire)!;

  return (
    <div className="space-y-8">
      <h1 className="text-4xl font-black uppercase tracking-tight">ONBOARDING</h1>

      {/* Stats */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {stats.map((k) => (
          <Card key={k.label} className="flex items-center gap-3 p-4">
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-primary/10 text-primary">
              <k.Icon className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{k.label}</p>
              <p className="text-xl font-bold tracking-tight">{k.value}</p>
            </div>
          </Card>
        ))}
      </div>

      <NewHiresInProgress />

      {/* Checklist PyME */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Checklist de incorporación</h2>
            <p className="text-xs text-muted-foreground">Personalizá el flujo por fases y tareas según tu empresa.</p>
          </div>
          <div className="flex items-center gap-2">
            <Select value={selectedHire} onValueChange={setSelectedHire}>
              <SelectTrigger className="w-[260px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {newHiresInProgress.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name} · {p.role}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" className="gap-1.5">
              <ClipboardList className="h-4 w-4" /> Nueva tarea
            </Button>
          </div>
        </div>

        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold">{currentHire.name}</p>
              <p className="text-xs text-muted-foreground">{currentHire.role} · Ingreso {currentHire.joined}</p>
            </div>
          </div>
        </Card>

        {phases.map((p, i) => (
          <PhaseCard
            key={p.id}
            phase={p}
            index={i}
            total={phases.length}
            onToggle={toggle}
            onMoveStep={moveStep}
            onMovePhaseUp={() => movePhase(i, -1)}
            onMovePhaseDown={() => movePhase(i, 1)}
          />
        ))}
      </div>

      {/* Pending actions */}
      <PendingActionsSection />
    </div>
  );
}
