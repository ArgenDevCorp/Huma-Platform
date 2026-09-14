import { createFileRoute } from "@tanstack/react-router";
import { PageTitle } from "@/components/page-title";
import { useMemo, useState } from "react";
import {
  Cake, Sparkles, UserPlus, UserMinus, Plus, ChevronLeft, ChevronRight,
  Mail, Clock, MoreHorizontal, Trash2, PartyPopper, Sprout, Building2, ClipboardList,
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
import { cn } from "@/lib/utils";
import { employees } from "@/lib/sample-data";

export const Route = createFileRoute("/dashboard/calendar")({ component: CalendarPage });

type EventType = "birthday" | "anniversary" | "firstMonth" | "ingreso" | "exit" | "company";

type CalEvent = {
  id: string;
  date: string; // YYYY-MM-DD (start)
  endDate?: string; // YYYY-MM-DD (optional end)
  type: EventType;
  title: string;
  team?: string;
  auto?: boolean;
  person?: string;
};

const TYPE_META: Record<EventType, { label: string; emoji: string; color: string; bg: string; icon: any }> = {
  birthday:    { label: "Cumpleaños",              emoji: "🎂", color: "#b78b1b", bg: "#fdf3c4", icon: Cake },
  anniversary: { label: "Aniversario",             emoji: "🎉", color: "#6e1b87", bg: "#ebdcf5", icon: Sparkles },
  firstMonth:  { label: "Primer mes en la empresa",emoji: "🌱", color: "#0e8a90", bg: "#cdeee9", icon: Sprout },
  ingreso:     { label: "Ingresos",                emoji: "👋", color: "#3aa074", bg: "#dff5e8", icon: UserPlus },
  exit:        { label: "Egreso (Último día)",     emoji: "🚪", color: "#c96a7e", bg: "#fbe2e8", icon: UserMinus },
  company:     { label: "Evento de la empresa",    emoji: "🏢", color: "#7d4fb8", bg: "#ece1f7", icon: Building2 },
};

const MONTHS = [
  "Enero","Febrero","Marzo","Abril","Mayo","Junio",
  "Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre",
];

function pad(n: number) { return n.toString().padStart(2, "0"); }
function fmt(y: number, m: number, d: number) { return `${y}-${pad(m + 1)}-${pad(d)}`; }
function todayParts() { const t = new Date(); return { y: t.getFullYear(), m: t.getMonth(), d: t.getDate() }; }

function autoEventsFor(year: number, month: number): CalEvent[] {
  const out: CalEvent[] = [];
  employees.forEach((e) => {
    const [, bm, bd] = e.birthday.split("-").map(Number);
    if (bm - 1 === month) {
      out.push({
        id: `auto-b-${e.id}-${year}`,
        date: fmt(year, month, bd),
        type: "birthday",
        title: `Cumple de ${e.name}`,
        person: e.name,
        team: e.dept,
        auto: true,
      });
    }
    const [jy, jm, jd] = e.joined.split("-").map(Number);
    if (jm - 1 === month && year > jy) {
      out.push({
        id: `auto-a-${e.id}-${year}`,
        date: fmt(year, month, jd),
        type: "anniversary",
        title: `Aniversario · ${e.name}`,
        person: e.name,
        team: e.dept,
        auto: true,
      });
    }
    if (year === jy) {
      const fm2 = new Date(jy, jm - 1, jd);
      fm2.setDate(fm2.getDate() + 30);
      if (fm2.getMonth() === month && fm2.getFullYear() === year) {
        out.push({
          id: `auto-fm-${e.id}`,
          date: fmt(fm2.getFullYear(), fm2.getMonth(), fm2.getDate()),
          type: "firstMonth",
          title: `Primer mes · ${e.name}`,
          person: e.name,
          team: e.dept,
          auto: true,
        });
      }
      if (jm - 1 === month) {
        out.push({
          id: `auto-i-${e.id}`,
          date: fmt(year, month, jd),
          type: "ingreso",
          title: `Ingreso · ${e.name}`,
          person: e.name,
          team: e.dept,
          auto: true,
        });
      }
    }
  });
  // Sample exits and company events
  if (month === 5 && year === 2025) {
    out.push({ id: "exit-1", date: "2025-06-22", type: "exit", title: "Último día · Gustavo Índigo", person: "Gustavo Índigo", team: "Comercial", auto: true });
    out.push({ id: "co-1", date: "2025-06-30", type: "company", title: "All-Hands trimestral", team: "Toda la empresa", auto: true });
  }
  return out;
}

function CalendarPage() {
  const t = todayParts();
  const [year, setYear] = useState(t.y);
  const [month, setMonth] = useState(t.m);
  const [view, setView] = useState<"month" | "week">("month");
  const [weekAnchor, setWeekAnchor] = useState<Date>(new Date());
  const [custom, setCustom] = useState<CalEvent[]>([]);
  const [editing, setEditing] = useState<CalEvent | null>(null);
  const [openDialog, setOpenDialog] = useState(false);
  const [activeTypes, setActiveTypes] = useState<Set<EventType>>(
    new Set<EventType>(["birthday","anniversary","firstMonth","ingreso","exit","company"]),
  );

  const auto = useMemo(() => autoEventsFor(year, month), [year, month]);
  const all = useMemo(
    () => [
      ...auto,
      ...custom.filter((c) => c.date.startsWith(`${year}-${pad(month + 1)}`)),
    ].filter((e) => activeTypes.has(e.type)),
    [auto, custom, year, month, activeTypes],
  );

  const byDay = useMemo(() => {
    const map: Record<number, CalEvent[]> = {};
    all.forEach((e) => {
      const startD = Number(e.date.slice(-2));
      const startMonth = e.date.slice(0, 7);
      const currentMonth = `${year}-${pad(month + 1)}`;
      if (!e.endDate || e.endDate === e.date) {
        (map[startD] ||= []).push(e);
        return;
      }
      // multi-day: fill each day of the current month within [start, end]
      const [sy, sm, sd] = e.date.split("-").map(Number);
      const [ey, em, ed] = e.endDate.split("-").map(Number);
      const start = new Date(sy, sm - 1, sd);
      const end = new Date(ey, em - 1, ed);
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        if (d.getFullYear() === year && d.getMonth() === month) {
          (map[d.getDate()] ||= []).push(e);
        }
      }
      // avoid unused-var lint
      void startMonth; void currentMonth;
    });
    return map;
  }, [all, year, month]);

  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: { day: number | null; date?: string }[] = [];
  for (let i = 0; i < firstDow; i++) cells.push({ day: null });
  for (let d = 1; d <= daysInMonth; d++) cells.push({ day: d, date: fmt(year, month, d) });
  while (cells.length % 7 !== 0) cells.push({ day: null });

  const yearOptions = Array.from({ length: 7 }, (_, i) => t.y - 2 + i);

  const openNewAt = (date: string, type: EventType = "company") => {
    setEditing({ id: "", date, type, title: "" });
    setOpenDialog(true);
  };
  const openExisting = (ev: CalEvent) => {
    if (ev.auto) return;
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
    if (view === "week") {
      const d = new Date(weekAnchor); d.setDate(d.getDate() - 7); setWeekAnchor(d);
      setYear(d.getFullYear()); setMonth(d.getMonth());
      return;
    }
    if (month === 0) { setMonth(11); setYear(year - 1); } else setMonth(month - 1);
  };
  const goNext = () => {
    if (view === "week") {
      const d = new Date(weekAnchor); d.setDate(d.getDate() + 7); setWeekAnchor(d);
      setYear(d.getFullYear()); setMonth(d.getMonth());
      return;
    }
    if (month === 11) { setMonth(0); setYear(year + 1); } else setMonth(month + 1);
  };
  const goToday = () => {
    const now = new Date();
    setMonth(now.getMonth()); setYear(now.getFullYear()); setWeekAnchor(now);
  };

  const toggleType = (type: EventType) =>
    setActiveTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type); else next.add(type);
      return next;
    });

  const todayStr = fmt(t.y, t.m, t.d);

  // Week-view cells (Mon-Sun anchored on weekAnchor)
  const weekStart = useMemo(() => {
    const d = new Date(weekAnchor);
    const dow = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - dow);
    d.setHours(0, 0, 0, 0);
    return d;
  }, [weekAnchor]);

  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart); d.setDate(d.getDate() + i); return d;
  });

  // Gmail compose helper
  const gmail = (subject: string, body: string) =>
    `https://mail.google.com/mail/?view=cm&fs=1&to=&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  const gcal = (title: string, startISO: string, endISO?: string) => {
    const s = startISO.replace(/-/g, "");
    const e = (endISO ?? startISO).replace(/-/g, "");
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${s}/${e}`;
  };

  const eventActions = (ev: CalEvent): { icon: any; label: string; href: string }[] => {
    const who = ev.person ?? ev.title;
    if (ev.type === "birthday")    return [{ icon: Cake,        label: "🎂 Enviar saludo",      href: gmail(`¡Feliz cumpleaños, ${who}!`, `Hola ${who},\n\nTodo el equipo de HUMA te desea un muy feliz cumpleaños. 🎂\n\n¡Que tengas un día genial!`) }];
    if (ev.type === "anniversary") return [{ icon: PartyPopper, label: "🎉 Enviar saludo",      href: gmail(`¡Feliz aniversario, ${who}!`, `Hola ${who},\n\n¡Gracias por un año más siendo parte de HUMA! 🎉`) }];
    if (ev.type === "ingreso")     return [{ icon: Mail,        label: "👋 Enviar bienvenida", href: gmail(`¡Bienvenido/a a HUMA, ${who}!`, `Hola ${who},\n\n¡Bienvenido/a al equipo! Estamos muy contentos de tenerte con nosotros.`) }];
    if (ev.type === "exit")        return [{ icon: Mail,        label: "🚪 Enviar despedida",  href: gmail(`Gracias por tu paso por HUMA, ${who}`, `Hola ${who},\n\nGracias por todo lo compartido. Te deseamos lo mejor en esta nueva etapa.`) }];
    if (ev.type === "company")     return [
      { icon: Mail, label: "📧 Comunicar evento", href: gmail(`Evento HUMA · ${ev.title}`, `Hola equipo,\n\nLes compartimos los detalles del próximo evento: ${ev.title}.`) },
      { icon: Clock, label: "📅 Calendarizar",   href: gcal(ev.title, ev.date, ev.endDate) },
    ];
    return [{ icon: Mail, label: "Enviar mail", href: gmail(ev.title, "") }];
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle>CALENDARIO</PageTitle>
        <Button onClick={() => openNewAt(todayStr)} className="gap-2">
          <Plus className="h-4 w-4" /> Agregar evento
        </Button>
      </div>

      {/* Top bar */}
      <Card className="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full" onClick={goPrev}><ChevronLeft className="h-4 w-4" /></Button>
          <Select value={String(month)} onValueChange={(v) => setMonth(Number(v))}>
            <SelectTrigger className="h-9 w-[140px] rounded-full border-none bg-muted/60 font-medium"><SelectValue /></SelectTrigger>
            <SelectContent>
              {MONTHS.map((m, i) => <SelectItem key={m} value={String(i)}>{m}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
            <SelectTrigger className="h-9 w-[100px] rounded-full border-none bg-muted/60 font-medium"><SelectValue /></SelectTrigger>
            <SelectContent>
              {yearOptions.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full" onClick={goNext}><ChevronRight className="h-4 w-4" /></Button>
          <Button variant="outline" size="sm" onClick={goToday} className="ml-1 h-9 rounded-full px-4 font-medium">Hoy</Button>
        </div>
        <div className="flex rounded-full bg-muted/60 p-1">
          <button
            onClick={() => setView("month")}
            className={cn("rounded-full px-4 py-1.5 text-xs font-semibold transition-all",
              view === "month" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            Vista Mes
          </button>
          <button
            onClick={() => setView("week")}
            className={cn("rounded-full px-4 py-1.5 text-xs font-semibold transition-all",
              view === "week" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            Vista Semana
          </button>
        </div>
      </Card>

      {/* Category chips */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Categorías:</span>
        {(Object.keys(TYPE_META) as EventType[]).map((k) => {
          const m = TYPE_META[k];
          const active = activeTypes.has(k);
          return (
            <button
              key={k}
              onClick={() => toggleType(k)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all",
                !active && "opacity-40 grayscale",
              )}
              style={{ background: m.bg, color: m.color }}
            >
              <span className="text-sm leading-none">{m.emoji}</span>
              {m.label}
            </button>
          );
        })}
      </div>

      {/* Calendar grid */}
      {view === "month" ? (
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
                  className={cn(
                    "group relative min-h-[110px] cursor-pointer border-b border-r border-border p-2 transition-colors hover:bg-accent/30",
                    c.day ? "" : "bg-muted/20",
                    (i + 1) % 7 === 0 && "border-r-0",
                  )}
                >
                  {c.day && (
                    <>
                      <div className="mb-1 flex items-center justify-between">
                        <span
                          className={cn(
                            "inline-grid h-6 w-6 place-items-center rounded-full text-xs font-medium",
                            isToday ? "bg-primary text-primary-foreground" : "text-foreground",
                          )}
                        >
                          {c.day}
                        </span>
                        {evs.length > 0 && (
                          <div className="flex gap-0.5">
                            {Array.from(new Set(evs.map((e) => e.type))).slice(0, 4).map((t) => (
                              <span key={t} className="h-1.5 w-1.5 rounded-full" style={{ background: TYPE_META[t].color }} />
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="space-y-1">
                        {evs.slice(0, 3).map((e) => {
                          const m = TYPE_META[e.type];
                          const Icon = m.icon;
                          return (
                            <button
                              key={e.id}
                              onClick={(ev) => { ev.stopPropagation(); openExisting(e); }}
                              className="flex w-full items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-left text-[11px] font-medium leading-tight transition-transform hover:scale-[1.02]"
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
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="grid grid-cols-7 border-b border-border bg-muted/40">
            {weekDays.map((d) => {
              const isToday = fmt(d.getFullYear(), d.getMonth(), d.getDate()) === todayStr;
              return (
                <div key={d.toISOString()} className="px-3 py-2 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"][weekDays.indexOf(d)]}
                  </p>
                  <p className={cn("mx-auto mt-1 inline-grid h-7 w-7 place-items-center rounded-full text-sm font-medium",
                    isToday ? "bg-primary text-primary-foreground" : "text-foreground")}>
                    {d.getDate()}
                  </p>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-7 min-h-[320px]">
            {weekDays.map((d) => {
              const ds = fmt(d.getFullYear(), d.getMonth(), d.getDate());
              const dayEvs = all.filter((e) => e.date === ds);
              return (
                <div
                  key={ds}
                  onClick={() => openNewAt(ds)}
                  className="cursor-pointer space-y-1.5 border-r border-border p-3 last:border-r-0 hover:bg-accent/20"
                >
                  {dayEvs.map((e) => {
                    const m = TYPE_META[e.type];
                    const Icon = m.icon;
                    return (
                      <button
                        key={e.id}
                        onClick={(ev) => { ev.stopPropagation(); openExisting(e); }}
                        className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs font-medium hover:scale-[1.02] transition-transform"
                        style={{ background: m.bg, color: m.color }}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{e.title}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Summary lists */}
      {(() => {
        const todayD = new Date(t.y, t.m, t.d); todayD.setHours(0,0,0,0);
        const in7 = new Date(todayD); in7.setDate(in7.getDate() + 7);
        const sorted = all.slice().sort((a, b) => a.date.localeCompare(b.date));
        const parse = (iso: string) => { const [y,m,d] = iso.split("-").map(Number); return new Date(y, m-1, d); };
        const next7 = sorted.filter((e) => { const d = parse(e.date); return d >= todayD && d <= in7; });
        // Todos los eventos del mes (incluye pasados)
        const monthAll = sorted;

        const renderCard = (e: CalEvent) => {
          const m = TYPE_META[e.type];
          const Icon = m.icon;
          const day = Number(e.date.slice(-2));
          const actions = eventActions(e);
          return (
            <Card key={e.id} className="p-3 transition-shadow hover:shadow-md">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl" style={{ background: m.bg, color: m.color }}>
                  <span className="text-base font-black leading-none">{pad(day)}</span>
                  <span className="mt-0.5 text-[9px] uppercase tracking-wider">{MONTHS[month].slice(0, 3)}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <Icon className="h-3 w-3" style={{ color: m.color }} />
                    <span className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: m.color }}>
                      {m.label}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-sm font-semibold">{e.person ?? e.title.replace(/^.*· /, "")}</p>
                  {e.team && <p className="truncate text-[11px] text-muted-foreground">Team {e.team}</p>}
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  {actions.map((a) => (
                    <Button key={a.label} asChild size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]">
                      <a href={a.href} target="_blank" rel="noreferrer">{a.label}</a>
                    </Button>
                  ))}
                </div>
              </div>
            </Card>
          );
        };

        return (
          <div className="space-y-8">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Próximos eventos</h2>
              <p className="mb-3 text-xs text-muted-foreground">Próximos 7 días</p>
              <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                {next7.length === 0
                  ? <Card className="p-6 text-center text-sm text-muted-foreground md:col-span-2 lg:col-span-3">No hay eventos en los próximos 7 días.</Card>
                  : next7.map(renderCard)}
              </div>
            </div>
            <div>
              <h2 className="mb-3 text-lg font-semibold tracking-tight">Eventos del mes</h2>
              <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                {monthAll.length === 0
                  ? <Card className="p-6 text-center text-sm text-muted-foreground md:col-span-2 lg:col-span-3">No hay eventos este mes.</Card>
                  : monthAll.map(renderCard)}
              </div>
            </div>
          </div>
        );
      })()}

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
              <div className="space-y-2">
                <Label>Duración</Label>
                <div className="flex gap-4 text-sm">
                  <label className="inline-flex items-center gap-2">
                    <input type="radio" checked={!editing.endDate}
                      onChange={() => setEditing({ ...editing, endDate: undefined })} />
                    Evento de un día
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input type="radio" checked={!!editing.endDate}
                      onChange={() => setEditing({ ...editing, endDate: editing.date })} />
                    Fecha inicio y fin
                  </label>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>{editing.endDate ? "Fecha inicio" : "Fecha"}</Label>
                  <Input type="date" value={editing.date}
                    onChange={(e) => setEditing({ ...editing, date: e.target.value })} />
                </div>
                {editing.endDate ? (
                  <div className="space-y-2">
                    <Label>Fecha fin</Label>
                    <Input type="date" value={editing.endDate}
                      onChange={(e) => setEditing({ ...editing, endDate: e.target.value })} />
                  </div>
                ) : (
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
                )}
              </div>
              {editing.endDate && (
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
              )}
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
