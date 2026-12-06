// Weekly news for Home: upcoming hires, planned exits, birthdays,
// anniversaries and company events. Each item links to where it can be acted on.
import type { PayrollPerson } from "@/lib/people/model";
import { peopleEvents } from "@/lib/people-events";
import { translate, type Lang } from "@/lib/i18n";

export type NewsCategory =
  | "hires"
  | "exits"
  | "birthdays"
  | "anniversaries"
  | "events"
  | "holidays";
/** How many weeks ahead upcoming hires are shown. */
export const UPCOMING_WEEKS = 3;
export type NewsLink =
  | { to: "/dashboard/calendar"; search: { date: string } }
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
export type CustomEventLite = { id?: string; date: string; title: string; team?: string };
/** B17: a day off of the week and where it applies (null = everyone). */
export type HolidayLite = {
  date: string;
  name: string;
  kind: "holiday" | "nonWorking";
  places: string[] | null;
  provisional: boolean;
};

const at = (iso: string) => new Date(`${iso}T12:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (date: string, n: number) => {
  const d = at(date);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
};
const intl = (lang: Lang | undefined, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(translate("home.intlLocale", undefined, lang), {
    ...opts,
    timeZone: "UTC",
  });
const fmt = (date: string, lang?: Lang) =>
  intl(lang, { day: "2-digit", month: "2-digit", year: "numeric" }).format(at(date));
const monthName = (d: Date, lang?: Lang) => intl(lang, { month: "long" }).format(d);
const weekdayName = (d: Date, lang?: Lang) => intl(lang, { weekday: "long" }).format(d);

/** Monday-to-Sunday week that contains `today`. */
export function weekOf(today: string) {
  const dow = at(today).getUTCDay();
  const start = addDays(today, -((dow + 6) % 7));
  return { start, end: addDays(start, 6) };
}

/** e.g. "Semana del 9 al 15 de noviembre" (or across months: "del 30 de noviembre al 6 de diciembre"). */
export function weekLabel(today: string, lang?: Lang) {
  const { start, end } = weekOf(today);
  const s = at(start),
    e = at(end);
  return s.getUTCMonth() === e.getUTCMonth()
    ? translate(
        "home.week.sameMonth",
        { start: s.getUTCDate(), end: e.getUTCDate(), month: monthName(e, lang) },
        lang,
      )
    : translate(
        "home.week.crossMonth",
        {
          start: s.getUTCDate(),
          startMonth: monthName(s, lang),
          end: e.getUTCDate(),
          endMonth: monthName(e, lang),
        },
        lang,
      );
}

/** "Hoy", "Mañana", "Ayer" or the weekday with its number ("Jueves 14"). */
export function dayLabel(date: string, today: string, lang?: Lang) {
  const diff = Math.round((at(date).getTime() - at(today).getTime()) / 86400000);
  if (diff === 0) return translate("home.day.today", undefined, lang);
  if (diff === 1) return translate("home.day.tomorrow", undefined, lang);
  if (diff === -1) return translate("home.day.yesterday", undefined, lang);
  const d = at(date);
  const name = weekdayName(d, lang);
  return translate(
    "home.day.weekday",
    { weekday: `${name[0].toUpperCase()}${name.slice(1)}`, day: d.getUTCDate() },
    lang,
  );
}

export function weeklyNews(
  people: PayrollPerson[],
  custom: CustomEventLite[],
  onboardingIds: Set<string>,
  today: string,
  lang?: Lang,
  holidays: readonly HolidayLite[] = [],
): NewsItem[] {
  const { start, end } = weekOf(today);
  const inWeek = (d: string) => !!d && d >= start && d <= end;
  const year = Number(start.slice(0, 4));
  const items: NewsItem[] = [];

  // Birthdays and anniversaries (only the yearly anniversary), of people still at the company.
  const auto = [
    ...peopleEvents(people, year),
    ...(end.slice(0, 4) !== start.slice(0, 4) ? peopleEvents(people, year + 1) : []),
  ];
  for (const e of auto) {
    if (!inWeek(e.date)) continue;
    if (e.type === "birthday") {
      items.push({
        id: e.id,
        category: "birthdays",
        kind: e.type,
        title: e.person,
        detail: translate("home.news.birthday", { team: e.team }, lang),
        date: e.date,
        link: { to: "/dashboard/calendar", search: { date: e.date } },
      });
    } else if (e.type === "anniversary") {
      const p = people.find((x) => x.name === e.person);
      const years = p ? Number(e.date.slice(0, 4)) - Number(p.joined.slice(0, 4)) : 0;
      items.push({
        id: e.id,
        category: "anniversaries",
        kind: e.type,
        title: e.person,
        detail: translate("home.news.anniversary", { count: years, team: e.team }, lang),
        date: e.date,
        link: { to: "/dashboard/calendar", search: { date: e.date } },
      });
    }
  }

  // Events added in Calendar.
  custom
    .filter((e) => inWeek(e.date))
    .forEach((e, i) => {
      items.push({
        id: e.id ? `event-${e.id}` : `evento-${i}-${e.date}`,
        category: "events",
        kind: "company",
        title: e.title,
        detail: e.team || translate("home.news.wholeCompany", undefined, lang),
        date: e.date,
        link: { to: "/dashboard/calendar", search: { date: e.date } },
      });
    });

  // Holidays and non-working days of the week (B17), with the locations where they apply.
  holidays
    .filter((h) => inWeek(h.date))
    .forEach((h, i) => {
      const where = h.places?.length
        ? h.places.join(", ")
        : translate("home.news.wholeCompany", undefined, lang);
      const kind = translate(
        h.kind === "holiday" ? "home.news.holiday" : "home.news.nonWorking",
        undefined,
        lang,
      );
      const provisional = h.provisional
        ? ` · ${translate("home.news.provisional", undefined, lang)}`
        : "";
      items.push({
        id: `holiday-${i}-${h.date}`,
        category: "holidays",
        kind: h.kind,
        title: h.name,
        detail: `${kind} · ${where}${provisional}`,
        date: h.date,
        link: { to: "/dashboard/calendar", search: { date: h.date } },
      });
    });

  // Upcoming hires: people about to start (from today and over the coming weeks).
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
      category: "hires",
      kind: "hire",
      title: p.name,
      detail: translate(
        "home.news.hire",
        { date: fmt(p.joined, lang), role: p.role, dept: p.dept },
        lang,
      ),
      date: p.joined,
      link: { to: "/dashboard/onboarding", search: { person: p.id } },
    });
  }

  // Planned exits: last day between today and Sunday.
  for (const p of people.filter((x) => x.exitDate && x.exitDate >= today && x.exitDate <= end)) {
    items.push({
      id: `baja-${p.id}`,
      category: "exits",
      kind: "exit",
      title: p.name,
      detail: translate("home.news.exit", { role: p.role, dept: p.dept }, lang),
      date: p.exitDate,
      link: { to: "/dashboard/offboarding", search: { person: p.id } },
    });
  }

  return items.sort((a, b) => a.date.localeCompare(b.date));
}
