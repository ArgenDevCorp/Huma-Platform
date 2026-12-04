// Novedades de la semana para Inicio: próximos ingresos, bajas planificadas, cumpleaños,
// aniversarios y eventos de la empresa. Cada novedad lleva a donde se puede actuar.
import type { PayrollPerson } from "@/lib/payroll-model";
import { peopleEvents } from "@/lib/people-events";

export type NewsCategory = "ingresos" | "bajas" | "cumpleanos" | "aniversarios" | "eventos";
/** Cuántas semanas hacia adelante se muestran los próximos ingresos. */
export const UPCOMING_WEEKS = 3;
export type NewsLink =
  | { to: "/dashboard/calendar"; search: { date: string } }
  | { to: "/dashboard/records"; search: { person: string } }
  | { to: "/dashboard/onboarding"; search: { person: string } }
  | { to: "/dashboard/offboarding"; search: { person: string } };
export type NewsItem = {
  id: string;
  category: NewsCategory;
  kind: string;
  title: string;
  detail: string;
  date: string;
  link: NewsLink;
};
export type CustomEventLite = { date: string; title: string; team?: string };

const DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];
const at = (iso: string) => new Date(`${iso}T12:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (date: string, n: number) => {
  const d = at(date);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
};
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
  const s = at(start),
    e = at(end);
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

export function weeklyNews(
  people: PayrollPerson[],
  custom: CustomEventLite[],
  onboardingIds: Set<string>,
  today: string,
): NewsItem[] {
  const { start, end } = weekOf(today);
  const inWeek = (d: string) => !!d && d >= start && d <= end;
  const year = Number(start.slice(0, 4));
  const items: NewsItem[] = [];

  // Cumpleaños y aniversarios (solo el aniversario anual), de quienes siguen en la empresa.
  const auto = [
    ...peopleEvents(people, year),
    ...(end.slice(0, 4) !== start.slice(0, 4) ? peopleEvents(people, year + 1) : []),
  ];
  for (const e of auto) {
    if (!inWeek(e.date)) continue;
    if (e.type === "birthday") {
      items.push({
        id: e.id,
        category: "cumpleanos",
        kind: e.type,
        title: e.person,
        detail: `Cumple años · ${e.team}`,
        date: e.date,
        link: { to: "/dashboard/calendar", search: { date: e.date } },
      });
    } else if (e.type === "anniversary") {
      const p = people.find((x) => x.name === e.person);
      const years = p ? Number(e.date.slice(0, 4)) - Number(p.joined.slice(0, 4)) : 0;
      items.push({
        id: e.id,
        category: "aniversarios",
        kind: e.type,
        title: e.person,
        detail: `Cumple ${years} ${years === 1 ? "año" : "años"} en la empresa · ${e.team}`,
        date: e.date,
        link: { to: "/dashboard/calendar", search: { date: e.date } },
      });
    }
  }

  // Eventos cargados en Calendarios.
  custom
    .filter((e) => inWeek(e.date))
    .forEach((e, i) => {
      items.push({
        id: `evento-${i}-${e.date}`,
        category: "eventos",
        kind: "company",
        title: e.title,
        detail: e.team || "Toda la empresa",
        date: e.date,
        link: { to: "/dashboard/calendar", search: { date: e.date } },
      });
    });

  // Próximos ingresos: personas que están por arrancar (desde hoy y en las próximas semanas).
  const until = addDays(end, UPCOMING_WEEKS * 7);
  for (const p of people.filter(
    (x) =>
      x.lifecycle !== "Baja" &&
      x.joined >= today &&
      x.joined <= until &&
      (onboardingIds.has(x.id) || x.lifecycle === "Próximo ingreso"),
  )) {
    items.push({
      id: `ingreso-${p.id}`,
      category: "ingresos",
      kind: "ingreso",
      title: p.name,
      detail: `Ingresa el ${fmt(p.joined)} · ${p.role} · ${p.dept}`,
      date: p.joined,
      link: { to: "/dashboard/onboarding", search: { person: p.name } },
    });
  }

  // Bajas planificadas: último día entre hoy y el domingo.
  for (const p of people.filter((x) => x.exitDate && x.exitDate >= today && x.exitDate <= end)) {
    items.push({
      id: `baja-${p.id}`,
      category: "bajas",
      kind: "exit",
      title: p.name,
      detail: `Último día · ${p.role} · ${p.dept}`,
      date: p.exitDate,
      link: { to: "/dashboard/offboarding", search: { person: p.name } },
    });
  }

  return items.sort((a, b) => a.date.localeCompare(b.date));
}
