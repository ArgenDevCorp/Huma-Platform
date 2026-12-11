/**
 * Inicio's weekly news, computed on the server: "this week" in the organization's timezone and
 * only the categories whose module the member can view. Pure (no I/O) so it is unit tested.
 */
import type { Lang } from "@/lib/i18n";
import { orgToday } from "@/lib/org-today";
import { buildPayrollModel, isCancelledHire } from "@/lib/people/model";
import type { AccessLevel, AppModule, ModuleAccess, RosterRow } from "@/lib/people/types";
import type { CompanyEvent } from "@/lib/calendar/types";
import { weeklyNews, type HolidayLite, type NewsCategory, type NewsItem } from "@/lib/weekly-news";

export type HomeNews = { today: string; items: NewsItem[] };

/** Modules that unlock each category (view on any of them is enough). */
export const NEWS_CATEGORY_MODULES: Record<NewsCategory, readonly AppModule[]> = {
  hires: ["onboarding", "payroll"],
  exits: ["offboarding", "payroll"],
  birthdays: ["payroll", "calendar"],
  anniversaries: ["payroll", "calendar"],
  events: ["calendar", "home"],
  holidays: ["home", "calendar", "absences"],
};

const canView = (level: AccessLevel | undefined) => level === "view" || level === "edit";

export function allowedNewsCategories(access: ModuleAccess): Set<NewsCategory> {
  return new Set(
    (Object.keys(NEWS_CATEGORY_MODULES) as NewsCategory[]).filter((c) =>
      NEWS_CATEGORY_MODULES[c].some((m) => canView(access[m])),
    ),
  );
}

export function homeNews(input: {
  rows: readonly RosterRow[];
  events: readonly CompanyEvent[];
  access: ModuleAccess;
  timezone: string;
  now?: Date;
  lang?: Lang;
  /** B17: days off of the week (only read when the category is allowed). */
  holidays?: readonly HolidayLite[];
}): HomeNews {
  const today = orgToday(input.timezone, input.now);
  const allowed = allowedNewsCategories(input.access);
  if (allowed.size === 0) return { today, items: [] };
  const model = buildPayrollModel(input.rows, today);
  const onboardingIds = new Set(
    model.all
      .filter((p) => p.stage === "onboarding" || p.lifecycle === "Próximo ingreso")
      .map((p) => p.id),
  );
  const custom = allowed.has("events")
    ? input.events.map((e) => ({
        id: e.id,
        date: e.startsOn,
        title: e.title,
        team: e.audience ?? undefined,
      }))
    : [];
  const items = weeklyNews(
    // PL-04: a cancelled hire is neither a hire nor an exit of the week.
    model.all.filter((p) => !isCancelledHire(p)),
    custom,
    onboardingIds,
    today,
    input.lang,
    allowed.has("holidays") ? (input.holidays ?? []) : [],
  ).filter((n) => allowed.has(n.category));
  return { today, items };
}

/**
 * PL-13: what Inicio shows for the news query. A failed load with nothing cached is an error
 * (with a retry), never "no hires / exits / events"; a failed background refetch keeps the
 * data already shown.
 */
export type HomeNewsView =
  | { state: "loading"; items: null }
  | { state: "error"; items: null }
  | { state: "ready"; items: NewsItem[] };

export function homeNewsView(
  data: { items: NewsItem[] } | undefined,
  isError: boolean,
): HomeNewsView {
  if (data) return { state: "ready", items: data.items };
  return isError ? { state: "error", items: null } : { state: "loading", items: null };
}
