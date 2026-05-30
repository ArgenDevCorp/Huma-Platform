import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  Cake, GraduationCap, Sparkles, UserPlus, Plus, ChevronLeft, ChevronRight,
  Mail, Clock, MoreHorizontal, Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { employees } from "@/lib/sample-data";

export const Route = createFileRoute("/dashboard/calendar")({ component: CalendarPage });

type EventType = "birthday" | "anniversary" | "firstMonth" | "ingreso" | "custom";

type CalEvent = {
  id: string;
  date: string; // YYYY-MM-DD
  type: EventType;
  title: string;
  team?: string;
  auto?: boolean;
};

const TYPE_META: Record<EventType, { label: string; color: string; bg: string; icon: typeof Cake }> = {
  birthday:    { label: "Cumpleaños",            color: "#a83b8f", bg: "#fde7f4", icon: Cake },
  ingreso:     { label: "Ingresos",              color: "#6e1b87", bg: "#ebdcf5", icon: UserPlus },
  firstMonth:  { label: "Primer mes en HUMA",    color: "#1f9d6e", bg: "#dff5e8", icon: GraduationCap },
  anniversary: { label: "Aniversario",           color: "#c98a1b", bg: "#fbeccb", icon: Sparkles },
  custom:      { label: "Evento",                color: "#4a5568", bg: "#e2e8f0", icon: Plus },
};

const MONTHS = [
  "Enero","Febrero","Marzo","Abril","Mayo","Junio",
  "Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre",
];

function pad(n: number) { return n.toString().padStart(2, "0"); }
function fmt(y: number, m: number, d: number) { return `${y}-${pad(m + 1)}-${pad(d)}`; }
function todayParts() { const t = new Date(); return { y: t.getFullYear(), m: t.getMonth(), d: t.getDate() }; }

/** Derive events from employees for a given (year, month). */
function autoEventsFor(year: number, month: number): CalEvent[] {
  const out: CalEvent[] = [];
  employees.forEach((e) => {
    const [by, bm, bd] = e.birthday.split("-").map(Number);
    if (bm - 1 === month) {
      out.push({
        id: `auto-b-${e.id}-${year}`,
        date: fmt(year, month, bd),
        type: "birthday",
        title: `Cumpleaños ${e.name}`,
        team: e.dept,
        auto: true,
      });
    }
    const [jy, jm, jd] = e.joined.split("-").map(Number);
    // Aniversario en el mismo mes/día de ingreso (si ya pasó al menos un año)
    if (jm - 1 === month && year > jy) {
      out.push({
        id: `auto-a-${e.id}-${year}`,
        date: fmt(year, month, jd),
        type: "anniversary",
        title: `${year - jy}° aniversario · ${e.name}`,
        team: e.dept,
        auto: true,
      });
    }
    // Primer mes en HUMA: 30 días después del ingreso (sólo en el año de ingreso)
    if (year === jy) {
      const fm = new Date(jy, jm - 1, jd);
      fm.setDate(fm.getDate() + 30);
      if (fm.getMonth() === month && fm.getFullYear() === year) {
        out.push({
          id: `auto-fm-${e.id}`,
          date: fmt(fm.getFullYear(), fm.getMonth(), fm.getDate()),
          type: "firstMonth",
          title: `Primer mes en HUMA · ${e.name}`,
          team: e.dept,
          auto: true,
        });
      }
      // Ingreso (sólo en el año de ingreso, mes coincidente)
      if (jm - 1 === month) {
        out.push({
          id: `auto-i-${e.id}`,
          date: fmt(year, month, jd),
          type: "ingreso",
          title: `Ingreso · ${e.name}`,
          team: e.dept,
          auto: true,
        });
      }
    }
  });
  return out;
}

function CalendarPage() {
  const t = todayParts();
  const [year, setYear] = useState(t.y);
  const [month, setMonth] = useState(t.m);
  const [custom, setCustom] = useState<CalEvent[]>([]);
  const [editing, setEditing] = useState<CalEvent | null>(null);
  const [openDialog, setOpenDialog] = useState(false);

  const auto = useMemo(() => autoEventsFor(year, month), [year, month]);
  const all = useMemo(
    () => [...auto, ...custom.filter((c) => c.date.startsWith(`${year}-${pad(month + 1)}`))],
    [auto, custom, year, month],
  );

  const byDay = useMemo(() => {
    const map: Record<number, CalEvent[]> = {};
    all.forEach((e) => {
      const d = Number(e.date.slice(-2));
      (map[d] ||= []).push(e);
    });
    return map;
  }, [all]);

  // Build month grid (6 rows × 7 cols, Mon-first)
  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7; // 0 = Mon
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: { day: number | null; date?: string }[] = [];
  for (let i = 0; i < firstDow; i++) cells.push({ day: null });
  for (let d = 1; d <= daysInMonth; d++) cells.push({ day: d, date: fmt(year, month, d) });
  while (cells.length % 7 !== 0) cells.push({ day: null });

  const yearOptions = Array.from({ length: 7 }, (_, i) => t.y - 2 + i);

  const openNewAt = (date: string) => {
    setEditing({ id: "", date, type: "custom", title: "" });
    setOpenDialog(true);
  };
  const openExisting = (ev: CalEvent) => {
    if (ev.auto) return; // auto-events not editable
    setEditing(ev);
    setOpenDialog(true);
  };
  const save = () => {
    if (!editing || !editing.title.trim()) return;
    setCustom((xs) => {
      if (editing.id) return xs.map((x) => (x.id === editing.id ? editing : x));
      return [...xs, { ...editing, id: `c-${Date.now()}` }];
    });
    setOpenDialog(false);
  };
  const remove = () => {
    if (!editing?.id) return;
    setCustom((xs) => xs.filter((x) => x.id !== editing.id));
    setOpenDialog(false);
  };

  const goPrev = () => {
    if (month === 0) { setMonth(11); setYear(year - 1); } else setMonth(month - 1);
  };
  const goNext = () => {
    if (month === 11) { setMonth(0); setYear(year + 1); } else setMonth(month + 1);
  };

  const todayStr = fmt(t.y, t.m, t.d);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Calendario</h1>
          <p className="text-sm text-muted-foreground">
            Cumpleaños, aniversarios, ingresos y primer mes en HUMA — detectados automáticamente.
          </p>
        </div>
        <Button onClick={() => openNewAt(todayStr)} className="gap-2">
          <Plus className="h-4 w-4" /> Agregar evento
        </Button>
      </div>

      {/* Controls */}
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" onClick={goPrev}><ChevronLeft className="h-4 w-4" /></Button>
          <Select value={String(month)} onValueChange={(v) => setMonth(Number(v))}>
            <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {MONTHS.map((m, i) => <SelectItem key={m} value={String(i)}>{m}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
            <SelectTrigger className="w-[110px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {yearOptions.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="ghost" size="icon" onClick={goNext}><ChevronRight className="h-4 w-4" /></Button>
          <Button variant="outline" size="sm" onClick={() => { setMonth(t.m); setYear(t.y); }}>Hoy</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(Object.keys(TYPE_META) as EventType[]).filter((k) => k !== "custom").map((k) => {
            const m = TYPE_META[k];
            return (
              <span key={k} className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium"
                style={{ background: m.bg, color: m.color }}>
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: m.color }} />
                {m.label}
              </span>
            );
          })}
        </div>
      </Card>

      {/* Month grid */}
      <Card className="overflow-hidden p-0">
        <div className="grid grid-cols-7 border-b border-border bg-muted/40 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"].map((d) => (
            <div key={d} className="px-3 py-2 text-center">{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((c, i) => {
            const isToday = c.date === todayStr;
            const evs = c.day ? byDay[c.day] || [] : [];
            return (
              <div
                key={i}
                onClick={() => c.date && openNewAt(c.date)}
                className={`group relative min-h-[110px] cursor-pointer border-b border-r border-border p-2 transition-colors hover:bg-accent/30 ${
                  c.day ? "" : "bg-muted/20"
                } ${(i + 1) % 7 === 0 ? "border-r-0" : ""}`}
              >
                {c.day && (
                  <>
                    <div className="mb-1 flex items-center justify-between">
                      <span
                        className={`inline-grid h-6 w-6 place-items-center rounded-full text-xs font-medium ${
                          isToday ? "bg-primary text-primary-foreground" : "text-foreground"
                        }`}
                      >
                        {c.day}
                      </span>
                      <span className="opacity-0 transition-opacity group-hover:opacity-100">
                        <Plus className="h-3.5 w-3.5 text-muted-foreground" />
                      </span>
                    </div>
                    <div className="space-y-1">
                      {evs.slice(0, 3).map((e) => {
                        const m = TYPE_META[e.type];
                        const Icon = m.icon;
                        return (
                          <button
                            key={e.id}
                            onClick={(ev) => { ev.stopPropagation(); openExisting(e); }}
                            className="flex w-full items-center gap-1 truncate rounded px-1.5 py-0.5 text-left text-[11px] font-medium leading-tight transition-opacity hover:opacity-80"
                            style={{ background: m.bg, color: m.color }}
                            title={e.title}
                          >
                            <Icon className="h-3 w-3 shrink-0" />
                            <span className="truncate">{e.title}</span>
                          </button>
                        );
                      })}
                      {evs.length > 3 && (
                        <p className="px-1 text-[10px] text-muted-foreground">+{evs.length - 3} más</p>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Summary list */}
      <div>
        <h2 className="mb-3 text-lg font-semibold tracking-tight">Próximos eventos del mes</h2>
        <div className="space-y-2">
          {all.length === 0 && (
            <Card className="p-6 text-center text-sm text-muted-foreground">
              No hay eventos este mes.
            </Card>
          )}
          {all
            .slice()
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((e) => {
              const m = TYPE_META[e.type];
              const Icon = m.icon;
              const day = Number(e.date.slice(-2));
              return (
                <Card key={e.id} className="flex flex-wrap items-center gap-4 p-4">
                  <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl"
                    style={{ background: m.bg, color: m.color }}>
                    <span className="text-lg font-black leading-none">{pad(day)}</span>
                    <span className="text-[10px] uppercase">{MONTHS[month].slice(0, 3)}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <Icon className="h-4 w-4" style={{ color: m.color }} />
                      <p className="truncate font-medium">{e.title}</p>
                      <Badge variant="secondary" className="ml-1 text-[10px]">{m.label}</Badge>
                    </div>
                    {e.team && <p className="mt-0.5 text-xs text-muted-foreground">Team {e.team}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" className="gap-1.5"><Mail className="h-3.5 w-3.5" />Enviar Mail</Button>
                    <Button variant="outline" size="sm" className="gap-1.5"><Clock className="h-3.5 w-3.5" />Programar</Button>
                    <Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4" /></Button>
                  </div>
                </Card>
              );
            })}
        </div>
      </div>

      {/* Dialog create/edit */}
      <Dialog open={openDialog} onOpenChange={setOpenDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Editar evento" : "Nuevo evento"}</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Título</Label>
                <Input
                  value={editing.title}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  placeholder="Ej: Reunión all-hands"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Fecha</Label>
                  <Input
                    type="date"
                    value={editing.date}
                    onChange={(e) => setEditing({ ...editing, date: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Tipo</Label>
                  <Select value={editing.type} onValueChange={(v) => setEditing({ ...editing, type: v as EventType })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {(Object.keys(TYPE_META) as EventType[]).map((k) => (
                        <SelectItem key={k} value={k}>{TYPE_META[k].label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Equipo (opcional)</Label>
                <Input
                  value={editing.team || ""}
                  onChange={(e) => setEditing({ ...editing, team: e.target.value })}
                  placeholder="Ej: Comercial"
                />
              </div>
            </div>
          )}
          <DialogFooter className="gap-2 sm:justify-between">
            {editing?.id ? (
              <Button variant="ghost" className="text-destructive" onClick={remove}>
                <Trash2 className="mr-2 h-4 w-4" /> Eliminar
              </Button>
            ) : <span />}
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setOpenDialog(false)}>Cancelar</Button>
              <Button onClick={save}>Guardar</Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
