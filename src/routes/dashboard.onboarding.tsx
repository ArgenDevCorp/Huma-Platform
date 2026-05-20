import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { onboardingTasks, employees, automations, calendarEvents } from "@/lib/sample-data";
import { Upload, FileText, MessageSquareHeart, Send, Mail, ClipboardList, Cake, Bell, Gift, CalendarHeart } from "lucide-react";

export const Route = createFileRoute("/dashboard/onboarding")({ component: Onboarding });

const automationIcons: Record<string, any> = {
  email: Mail, survey: ClipboardList, reminder: Bell, birthday: Cake,
};

function MonthCalendar() {
  // Simple June 2025 calendar
  const year = 2025, month = 5; // 0-indexed
  const first = new Date(year, month, 1);
  const startWeekday = (first.getDay() + 6) % 7; // make Mon=0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: Array<number | null> = [];
  for (let i = 0; i < startWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const eventsByDay: Record<number, typeof calendarEvents> = {};
  for (const e of calendarEvents) {
    const day = parseInt(e.date.split("-")[2], 10);
    (eventsByDay[day] ||= []).push(e);
  }

  const dot = (t: string) =>
    t === "birthday" ? "bg-warning" : t === "onboarding" ? "bg-primary" : "bg-success";

  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h3 className="font-semibold">Calendario de personas</h3>
          <p className="text-xs text-muted-foreground">Junio 2025 — cumpleaños y eventos</p>
        </div>
        <div className="flex gap-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-warning" /> Cumple</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-primary" /> Onboarding</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-success" /> Encuesta</span>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
        {["L", "M", "X", "J", "V", "S", "D"].map((d) => <div key={d} className="py-1 font-medium">{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((d, i) => (
          <div
            key={i}
            className={`aspect-square rounded-md border p-1.5 text-left text-xs ${
              d ? "border-border bg-card" : "border-transparent"
            }`}
          >
            {d && (
              <>
                <p className="font-medium text-foreground">{d}</p>
                <div className="mt-1 flex flex-wrap gap-0.5">
                  {(eventsByDay[d] || []).map((e, j) => (
                    <span key={j} title={e.title} className={`h-1.5 w-1.5 rounded-full ${dot(e.type)}`} />
                  ))}
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

function UpcomingBirthdays() {
  const items = calendarEvents.filter((e) => e.type === "birthday").slice(0, 5);
  return (
    <Card className="p-5">
      <div className="flex items-center gap-2">
        <Gift className="h-4 w-4 text-primary" />
        <h3 className="font-semibold">Próximos cumpleaños</h3>
      </div>
      <ul className="mt-3 divide-y divide-border">
        {items.map((e, i) => {
          const day = parseInt(e.date.split("-")[2], 10);
          return (
            <li key={i} className="flex items-center justify-between py-2.5 text-sm">
              <span>{e.title.replace("Cumple de ", "")}</span>
              <Badge variant="secondary">{day} jun</Badge>
            </li>
          );
        })}
      </ul>
      <Button variant="outline" className="mt-3 w-full"><Cake className="mr-2 h-4 w-4" /> Configurar saludos</Button>
    </Card>
  );
}

function AutomationsList() {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CalendarHeart className="h-4 w-4 text-primary" />
          <h3 className="font-semibold">Tareas y automatizaciones</h3>
        </div>
        <Badge variant="secondary">{automations.length} programadas</Badge>
      </div>
      <ul className="mt-4 space-y-2">
        {automations.map((a) => {
          const Icon = automationIcons[a.type] ?? Bell;
          return (
            <li key={a.id} className="flex items-center gap-3 rounded-lg border border-border bg-card p-3">
              <div className="grid h-9 w-9 place-items-center rounded-md bg-accent text-accent-foreground">
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{a.title}</p>
                <p className="truncate text-xs text-muted-foreground">{a.who} · {a.when}</p>
              </div>
              <Badge className={a.status === "Pendiente" ? "bg-warning text-warning-foreground" : ""} variant={a.status === "Pendiente" ? "default" : "secondary"}>
                {a.status}
              </Badge>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function Onboarding() {
  const [tasks, setTasks] = useState(onboardingTasks);
  const done = tasks.filter((t) => t.done).length;
  const pct = Math.round((done / tasks.length) * 100);
  const onboardingHires = employees.filter((e) => e.status === "Onboarding");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Onboarding</h1>
        <p className="text-sm text-muted-foreground">HUMA te dice cuándo enviar la bienvenida, las encuestas y qué cumpleaños se acercan.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <AutomationsList />
        <MonthCalendar />
        <UpcomingBirthdays />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold">Checklist — Sofía Almeida</h3>
              <p className="text-xs text-muted-foreground">Ingresó el 2 may 2025 · HR Partner</p>
            </div>
            <Badge variant="secondary">{done}/{tasks.length} hechas</Badge>
          </div>
          <Progress value={pct} className="mt-4" />
          <ul className="mt-6 space-y-3">
            {tasks.map((t) => (
              <li key={t.id} className="flex items-center gap-3 rounded-lg border border-border p-3">
                <Checkbox
                  checked={t.done}
                  onCheckedChange={(v) =>
                    setTasks((ts) => ts.map((x) => x.id === t.id ? { ...x, done: !!v } : x))
                  }
                />
                <span className={`flex-1 text-sm ${t.done ? "text-muted-foreground line-through" : ""}`}>{t.title}</span>
              </li>
            ))}
          </ul>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-primary" />
              <h3 className="font-semibold">Documentos</h3>
            </div>
            <div className="mt-4 grid place-items-center rounded-lg border-2 border-dashed border-border p-6 text-center">
              <FileText className="h-6 w-6 text-muted-foreground" />
              <p className="mt-2 text-sm font-medium">Arrastrá archivos o click para subir</p>
              <p className="text-xs text-muted-foreground">PDF, PNG hasta 10MB</p>
              <Input type="file" className="mt-3 max-w-xs" />
            </div>
            <ul className="mt-4 space-y-2 text-sm">
              {["Carta-oferta.pdf", "DNI.png", "Formulario-fiscal.pdf"].map((f) => (
                <li key={f} className="flex items-center justify-between rounded-md bg-muted/40 px-3 py-2">
                  <span className="flex items-center gap-2"><FileText className="h-3.5 w-3.5 text-muted-foreground" /> {f}</span>
                  <Badge variant="secondary">Subido</Badge>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2">
              <MessageSquareHeart className="h-4 w-4 text-primary" />
              <h3 className="font-semibold">Mensaje de bienvenida</h3>
            </div>
            <Textarea className="mt-3" rows={4} defaultValue="¡Bienvenida al equipo, Sofía! Nos alegra mucho tenerte. Esta semana tu buddy va a ser Lucas — te escribe en el día." />
            <Button className="mt-3 w-full"><Send className="mr-2 h-4 w-4" /> Enviar al nuevo ingreso</Button>
          </Card>
        </div>
      </div>

      <Card className="p-5">
        <h3 className="font-semibold">Seguimiento de nuevos ingresos</h3>
        <div className="mt-4 divide-y divide-border">
          {onboardingHires.map((h) => (
            <div key={h.id} className="flex items-center gap-4 py-3">
              <div className="grid h-10 w-10 place-items-center rounded-full bg-accent text-accent-foreground text-sm font-medium">
                {h.name.split(" ").map((n) => n[0]).join("")}
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium">{h.name}</p>
                <p className="text-xs text-muted-foreground">{h.role} · {h.office}</p>
              </div>
              <div className="w-40">
                <Progress value={h.id === "E-1044" ? 43 : 18} />
              </div>
              <Badge variant="secondary">Día {h.id === "E-1044" ? 18 : 5}</Badge>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
