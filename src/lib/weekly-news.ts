// Novedades de la semana para Inicio: cumpleaños y aniversarios, eventos de la empresa,
// ingresos, bajas y personas en onboarding. Cada novedad lleva a donde se puede actuar.
import type { PayrollPerson } from "@/lib/payroll-model";
import { peopleEvents } from "@/lib/people-events";

export type NewsCategory = "celebraciones" | "eventos" | "ingresos" | "bajas" | "onboarding";
export type NewsLink =
  | { to: "/dashboard/calendar"; search: { date: string } }
  | { to: "/dashboard/records"; search: { person: string } }
  | { to: "/dashboard/onboarding"; search: { person: string } }
  | { to: "/dashboard/offboarding"; search: { person: string } };
export type NewsItem = { id: string; category: NewsCategory; kind: string; title: string; detail: string; date: string; link: NewsLink };
export type CustomEventLite = { date: string; title: string; team?: string };

const DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const at = (iso: string) => new Date(`${iso}T12:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (date: string, n: number) => { const d = at(date); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const fmt = (date: string) => date.split("-").reverse().join("/");

/** Semana de lunes a domingo que contiene `today`. */
export function weekOf(today: string) {
  const dow = at(today).getUTCDay();
  const start = addDays(today, -((dow + 6) % 7));
  return { start, end: addDays(start, 6) };
}

/** "Semana del 9 al 15 de noviembre" (o entre meses: "del 30 de noviembre al 6 de diciembre"). */
export function weekLabel(today: string) {
  const { start, end } = weekOf(today);
  const s = at(start), e = at(end);
  return s.getUTCMonth() === e.getUTCMonth()
    ? `Semana del ${s.getUTCDate()} al ${e.getUTCDate()} de ${MONTHS[e.getUTCMonth()]}`
    : `Semana del ${s.getUTCDate()} de ${MONTHS[s.getUTCMonth()]} al ${e.getUTCDate()} de ${MONTHS[e.getUTCMonth()]}`;
}

/** "Hoy", "Mañana", "Ayer" o el día de la semana con su número ("Jueves 14"). */
export function dayLabel(date: string, today: string) {
  const diff = Math.round((at(date).getTime() - at(today).getTime()) / 86400000);
  if (diff === 0) return "Hoy";
  if (diff === 1) return "Mañana";
  if (diff === -1) return "Ayer";
  const d = at(date);
  const name = DAYS[d.getUTCDay()];
  return `${name[0].toUpperCase()}${name.slice(1)} ${d.getUTCDate()}`;
}

export function weeklyNews(people: PayrollPerson[], custom: CustomEventLite[], onboardingIds: Set<string>, today: string): NewsItem[] {
  const { start, end } = weekOf(today);
  const inWeek = (d: string) => !!d && d >= start && d <= end;
  const year = Number(start.slice(0, 4));
  const items: NewsItem[] = [];

  // Cumpleaños, aniversarios y primer mes (de quienes siguen en la empresa).
  const auto = [...peopleEvents(people, year), ...(end.slice(0, 4) !== start.slice(0, 4) ? peopleEvents(people, year + 1) : [])];
  for (const e of auto) {
    if (!inWeek(e.date) || !["birthday", "anniversary", "firstMonth"].includes(e.type)) continue;
    const p = people.find((x) => x.name === e.person);
    const years = p && e.type === "anniversary" ? Number(e.date.slice(0, 4)) - Number(p.joined.slice(0, 4)) : 0;
    const what = e.type === "birthday" ? "Cumple años" : e.type === "anniversary" ? `Cumple ${years} ${years === 1 ? "año" : "años"} en la empresa` : "Cumple su primer mes";
    items.push({ id: e.id, category: "celebraciones", kind: e.type, title: e.person, detail: `${what} · ${e.team}`, date: e.date, link: { to: "/dashboard/calendar", search: { date: e.date } } });
  }

  // Eventos cargados en Calendarios.
  custom.filter((e) => inWeek(e.date)).forEach((e, i) => {
    items.push({ id: `evento-${i}-${e.date}`, category: "eventos", kind: "company", title: e.title, detail: e.team || "Toda la empresa", date: e.date, link: { to: "/dashboard/calendar", search: { date: e.date } } });
  });

  // Ingresos de la semana: van a su onboarding si lo tienen, si no a su legajo.
  const ingresos = people.filter((p) => inWeek(p.joined) && p.lifecycle !== "Baja");
  for (const p of ingresos) {
    items.push({
      id: `ingreso-${p.id}`, category: "ingresos", kind: "ingreso", title: p.name, detail: `${p.role} · ${p.dept}`, date: p.joined,
      link: onboardingIds.has(p.id) ? { to: "/dashboard/onboarding", search: { person: p.name } } : { to: "/dashboard/records", search: { person: p.name } },
    });
  }

  // Bajas: último día esta semana. Si todavía no se fue, a su offboarding.
  for (const p of people.filter((x) => inWeek(x.exitDate))) {
    items.push({
      id: `baja-${p.id}`, category: "bajas", kind: "exit", title: p.name, detail: `Último día · ${p.role} · ${p.dept}`, date: p.exitDate,
      link: p.exitDate >= today ? { to: "/dashboard/offboarding", search: { person: p.name } } : { to: "/dashboard/records", search: { person: p.name } },
    });
  }

  // En onboarding: quienes están incorporándose y no entraron ya en "Ingresos" (ingresan en las próximas 3 semanas).
  const shown = new Set(ingresos.map((p) => p.id));
  for (const p of people.filter((x) => onboardingIds.has(x.id) && !shown.has(x.id) && x.joined > end && x.joined <= addDays(end, 21))) {
    items.push({ id: `onb-${p.id}`, category: "onboarding", kind: "onboarding", title: p.name, detail: `Ingresa el ${fmt(p.joined)} · ${p.role}`, date: p.joined, link: { to: "/dashboard/onboarding", search: { person: p.name } } });
  }

  return items.sort((a, b) => a.date.localeCompare(b.date));
}
