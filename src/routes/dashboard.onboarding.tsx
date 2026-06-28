import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  UserPlus, UserMinus, Users, CheckCircle2, Calendar as CalIcon,
  Mail, Clock, User, Sparkles, ListChecks, Zap, Paperclip, Cake,
  Award, ClipboardList, FileText, Megaphone, Sprout, MoreHorizontal,
} from "lucide-react";
import {
  onboardingSteps, offboardingSteps, payrollActions, pendingActions,
  newHiresInProgress, upcomingMilestones, type OnbStep, type PendingAction,
} from "@/lib/sample-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dashboard/onboarding")({ component: Onboarding });

const VIOLET = "#6e1b87";
const TURQ = "#17afb7";

type Tab = "ingresos" | "nomina" | "bajas";

const ICONS: Record<string, any> = {
  cake: Cake, sparkles: Sparkles, clipboard: ClipboardList, calendar: CalIcon,
  sprout: Sprout, award: Award, megaphone: Megaphone, file: FileText,
};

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

function ChecklistCard({ title, subtitle, steps, color }: { title: string; subtitle: string; steps: OnbStep[]; color: string }) {
  const [list, setList] = useState(steps);
  const done = list.filter((s) => s.done).length;
  const pct = Math.round((done / list.length) * 100);
  const toggle = (id: number) => setList((xs) => xs.map((x) => x.id === id ? { ...x, done: !x.done } : x));
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">{title}</h3>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <div className="rounded-full px-3 py-1 text-xs font-semibold text-white" style={{ background: color }}>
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
  );
}

function MilestoneIcon({ type }: { type: string }) {
  const map: Record<string, { Icon: any; color: string; bg: string }> = {
    ingreso: { Icon: UserPlus, color: "#3aa074", bg: "#dff5e8" },
    baja: { Icon: UserMinus, color: "#c96a7e", bg: "#fbe2e8" },
    aniversario: { Icon: Sparkles, color: VIOLET, bg: "#ebdcf5" },
  };
  const m = map[type] ?? map.ingreso;
  return (
    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full" style={{ background: m.bg, color: m.color }}>
      <m.Icon className="h-3.5 w-3.5" />
    </span>
  );
}

function UpcomingMilestones() {
  return (
    <Card className="p-6">
      <div className="flex items-center gap-2">
        <CalIcon className="h-4 w-4 text-primary" />
        <h3 className="text-lg font-semibold">Próximos hitos</h3>
      </div>
      <p className="text-xs text-muted-foreground">Ingresos, bajas y aniversarios — acciones operativas de RRHH.</p>
      <div className="mt-4 space-y-2">
        {upcomingMilestones.map((m) => (
          <div key={m.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3 transition-shadow hover:shadow-sm">
            <div className="flex h-12 w-14 flex-col items-center justify-center rounded-xl bg-muted">
              <span className="text-lg font-black leading-none">{String(m.day).padStart(2, "0")}</span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{m.month}</span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <MilestoneIcon type={m.type} />
                <p className="truncate text-sm font-semibold">{m.title}</p>
              </div>
              <p className="text-xs text-muted-foreground">{m.area}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button variant="outline" size="sm" className="gap-1.5"><ListChecks className="h-3.5 w-3.5" />Ver checklist</Button>
              <Button variant="outline" size="sm" className="gap-1.5"><Mail className="h-3.5 w-3.5" />Enviar mail</Button>
              <Button variant="outline" size="sm" className="gap-1.5"><Clock className="h-3.5 w-3.5" />Programar</Button>
              <Button variant="ghost" size="sm" className="gap-1.5"><User className="h-3.5 w-3.5" />Ver perfil</Button>
            </div>
          </div>
        ))}
      </div>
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

function PayrollSection() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {payrollActions.map((a) => {
        const Icon = ICONS[a.icon] ?? Sparkles;
        return (
          <Card key={a.id} className="flex items-start gap-4 p-5 transition-shadow hover:shadow-md">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{a.title}</p>
              <p className="text-xs text-muted-foreground">{a.detail}</p>
            </div>
            <Button size="sm" variant="outline">{a.action}</Button>
          </Card>
        );
      })}
    </div>
  );
}

function Onboarding() {
  const [tab, setTab] = useState<Tab>("ingresos");
  const [selectedHire, setSelectedHire] = useState(newHiresInProgress[0].id);

  const stats = useMemo(() => {
    if (tab === "ingresos") {
      return [
        { label: "En proceso", value: String(newHiresInProgress.length), Icon: UserPlus },
        { label: "Próximos 7 días", value: "2", Icon: CalIcon },
        { label: "Tasa de finalización", value: "78%", Icon: CheckCircle2 },
        { label: "Tiempo promedio", value: "14 días", Icon: Clock },
      ];
    }
    if (tab === "bajas") {
      return [
        { label: "Bajas del mes", value: "3", Icon: UserMinus },
        { label: "Encuestas pendientes", value: "2", Icon: ClipboardList },
        { label: "Entrevistas de salida", value: "1", Icon: User },
        { label: "Equipos por devolver", value: "2", Icon: Paperclip },
      ];
    }
    return [
      { label: "Nómina activa", value: "286", Icon: Users },
      { label: "Cumpleaños del mes", value: "5", Icon: Cake },
      { label: "Aniversarios del mes", value: "4", Icon: Award },
      { label: "Encuesta de clima", value: "1 jul", Icon: ClipboardList },
    ];
  }, [tab]);

  return (
    <div className="space-y-8">
      {/* Title */}
      <h1 className="text-4xl font-black uppercase tracking-tight">ONBOARDING</h1>

      {/* Big tabs */}
      <div className="inline-flex rounded-2xl border border-border bg-card p-1.5 shadow-sm">
        {([
          { key: "ingresos", label: "Ingresos", Icon: UserPlus },
          { key: "nomina", label: "Nómina", Icon: Users },
          { key: "bajas", label: "Bajas", Icon: UserMinus },
        ] as { key: Tab; label: string; Icon: any }[]).map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-all",
                active ? "text-white shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
              style={active ? { background: t.key === "bajas" ? "#c96a7e" : t.key === "nomina" ? TURQ : VIOLET } : undefined}
            >
              <t.Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Stats row */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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

      {/* Tab content */}
      {tab === "ingresos" && (
        <>
          <NewHiresInProgress />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold tracking-tight">Checklist de incorporación</h2>
            <Select value={selectedHire} onValueChange={setSelectedHire}>
              <SelectTrigger className="w-[260px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {newHiresInProgress.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name} · {p.role}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {(() => {
            const p = newHiresInProgress.find((h) => h.id === selectedHire)!;
            return (
              <ChecklistCard
                title={p.name}
                subtitle={`${p.role} · Ingreso ${p.joined}`}
                steps={onboardingSteps}
                color={VIOLET}
              />
            );
          })()}
        </>
      )}

      {tab === "nomina" && (
        <PayrollSection />
      )}

      {tab === "bajas" && (
        <ChecklistCard
          title="Gustavo Índigo"
          subtitle="Comercial · Último día: 22 de junio"
          steps={offboardingSteps}
          color="#c96a7e"
        />
      )}

      {/* Upcoming milestones — always visible */}
      <UpcomingMilestones />

      {/* Pending actions — moved down */}
      <PendingActionsSection />
    </div>
  );
}
