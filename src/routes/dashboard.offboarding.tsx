import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  UserMinus, ClipboardList, User, Paperclip, MoreHorizontal,
  CheckCircle2, ListChecks, Clock, Zap, Mail,
} from "lucide-react";
import { offboardingSteps, pendingActions, exits, type OnbStep, type PendingAction } from "@/lib/sample-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dashboard/offboarding")({ component: Offboarding });

const CORAL = "#c96a7e";

function StepRow({ step, onToggle }: { step: OnbStep; onToggle: (id: number) => void }) {
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 transition-shadow hover:shadow-sm">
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
      <div className="flex items-center gap-1.5">
        <Button variant="ghost" size="sm" className="gap-1.5 text-xs"><User className="h-3.5 w-3.5" />Asignar</Button>
        <Button variant="ghost" size="sm" className="gap-1.5 text-xs"><Paperclip className="h-3.5 w-3.5" />Adjuntar</Button>
        <Button variant="ghost" size="icon" className="h-7 w-7"><MoreHorizontal className="h-4 w-4" /></Button>
      </div>
    </li>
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

function Offboarding() {
  const [list, setList] = useState(offboardingSteps);
  const done = list.filter((s) => s.done).length;
  const pct = Math.round((done / list.length) * 100);
  const toggle = (id: number) => setList((xs) => xs.map((x) => (x.id === id ? { ...x, done: !x.done } : x)));

  const buckets: { key: PendingAction["bucket"]; title: string }[] = [
    { key: "today", title: "Para hoy" },
    { key: "week", title: "Próximos 7 días" },
    { key: "scheduled", title: "Programadas" },
  ];

  const stats = [
    { label: "Bajas del mes", value: String(exits.filter(x => x.exitDate.startsWith("2025-06")).length || 1), Icon: UserMinus },
    { label: "Encuestas pendientes", value: "2", Icon: ClipboardList },
    { label: "Entrevistas de salida", value: "1", Icon: User },
    { label: "Equipos por devolver", value: "2", Icon: Paperclip },
  ];

  return (
    <div className="space-y-8">
      <h1 className="text-4xl font-black uppercase tracking-tight">OFFBOARDING</h1>

      {/* KPI cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((k) => (
          <Card key={k.label} className="flex items-center gap-3 p-4">
            <div className="grid h-10 w-10 place-items-center rounded-lg" style={{ background: "#fbe2e8", color: CORAL }}>
              <k.Icon className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{k.label}</p>
              <p className="text-xl font-bold tracking-tight">{k.value}</p>
            </div>
          </Card>
        ))}
      </div>

      {/* Checklist */}
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold">Gustavo Índigo</h3>
            <p className="text-sm text-muted-foreground">Comercial · Último día: 22 de junio</p>
          </div>
          <div className="rounded-full px-3 py-1 text-xs font-semibold text-white" style={{ background: CORAL }}>
            {done}/{list.length} completados
          </div>
        </div>
        <div className="mt-4">
          <Progress value={pct} />
          <p className="mt-1 text-xs text-muted-foreground">{pct}% avanzado</p>
        </div>
        <ul className="mt-5 space-y-2">
          {list.map((s) => <StepRow key={s.id} step={s} onToggle={toggle} />)}
        </ul>
      </Card>

      {/* Pending actions */}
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
    </div>
  );
}
