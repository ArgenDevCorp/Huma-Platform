/**
 * Argentine holidays by rule (Ley 27.399, arts. 1 and 6). Used to load next years as
 * `provisional` until the decrees are published (decision 2) and by scripts/holidays.test.ts
 * to check the provisional entries of supabase/holidays/AR.json.
 */
import { dayNumber, isoDate, isoWeekday } from "./day-set";
import type { HolidayCategory } from "./types";

/** Kind as stored in the catalog (database enum values). */
export type CatalogKind = "holiday" | "non_working";

export type RuleHoliday = {
  /** Stable key `<year>-<slug>`. */
  key: string;
  date: string;
  kind: CatalogKind;
  category: HolidayCategory;
  nameEs: string;
  nameEn: string;
  /** Movable holidays: the legal date before the art. 6 move (null when not moved). */
  originalDate: string | null;
  status: "provisional";
  source: "rule";
};

/** Easter Sunday (anonymous Gregorian algorithm), ISO date. */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Art. 6 move: Tuesday and Wednesday go to the previous Monday; Thursday and Friday to the
 * next Monday; Monday, Saturday and Sunday stay.
 */
export function moveMovable(date: string): string {
  const day = dayNumber(date);
  const dow = isoWeekday(day);
  if (dow === 2 || dow === 3) return isoDate(day - (dow - 1));
  if (dow === 4 || dow === 5) return isoDate(day + (8 - dow));
  return date;
}

const md = (year: number, m: number, d: number) =>
  `${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Holidays of `year` by rule, all `provisional` / `rule`, sorted by date then key. */
export function argentinaRuleHolidays(year: number): RuleHoliday[] {
  const easter = dayNumber(easterSunday(year));
  const fixed = (
    slug: string,
    date: string,
    nameEs: string,
    nameEn: string,
    kind: CatalogKind = "holiday",
  ): RuleHoliday => ({
    key: `${year}-${slug}`,
    date,
    kind,
    category: "fixed",
    nameEs,
    nameEn,
    originalDate: null,
    status: "provisional",
    source: "rule",
  });
  const movable = (slug: string, legal: string, nameEs: string, nameEn: string): RuleHoliday => {
    const date = moveMovable(legal);
    return {
      key: `${year}-${slug}`,
      date,
      kind: "holiday",
      category: "movable",
      nameEs,
      nameEn,
      originalDate: date === legal ? null : legal,
      status: "provisional",
      source: "rule",
    };
  };
  const list: RuleHoliday[] = [
    fixed("ano-nuevo", md(year, 1, 1), "Año Nuevo", "New Year"),
    fixed("carnaval-lunes", isoDate(easter - 48), "Carnaval", "Carnival"),
    fixed("carnaval-martes", isoDate(easter - 47), "Carnaval", "Carnival"),
    fixed(
      "memoria",
      md(year, 3, 24),
      "Día Nacional de la Memoria por la Verdad y la Justicia",
      "Day of Remembrance for Truth and Justice",
    ),
    fixed(
      "malvinas",
      md(year, 4, 2),
      "Día del Veterano y de los Caídos en la Guerra de Malvinas",
      "Malvinas Veterans and Fallen Day",
    ),
    fixed("jueves-santo", isoDate(easter - 3), "Jueves Santo", "Holy Thursday", "non_working"),
    fixed("viernes-santo", isoDate(easter - 2), "Viernes Santo", "Good Friday"),
    fixed("trabajador", md(year, 5, 1), "Día del Trabajador", "Labour Day"),
    fixed("revolucion-mayo", md(year, 5, 25), "Día de la Revolución de Mayo", "May Revolution Day"),
    movable(
      "guemes",
      md(year, 6, 17),
      "Paso a la Inmortalidad del General Martín Miguel de Güemes",
      "Anniversary of the death of General Güemes",
    ),
    fixed(
      "belgrano",
      md(year, 6, 20),
      "Paso a la Inmortalidad del General Manuel Belgrano",
      "Flag Day (General Belgrano)",
    ),
    fixed("independencia", md(year, 7, 9), "Día de la Independencia", "Independence Day"),
    movable(
      "san-martin",
      md(year, 8, 17),
      "Paso a la Inmortalidad del General José de San Martín",
      "Anniversary of the death of General San Martín",
    ),
    movable(
      "diversidad-cultural",
      md(year, 10, 12),
      "Día del Respeto a la Diversidad Cultural",
      "Day of Respect for Cultural Diversity",
    ),
    movable(
      "soberania",
      md(year, 11, 20),
      "Día de la Soberanía Nacional",
      "National Sovereignty Day",
    ),
    fixed("inmaculada", md(year, 12, 8), "Inmaculada Concepción de María", "Immaculate Conception"),
    fixed("navidad", md(year, 12, 25), "Navidad", "Christmas Day"),
  ];
  return list.sort((a, b) =>
    a.date === b.date ? a.key.localeCompare(b.key) : a.date < b.date ? -1 : 1,
  );
}
