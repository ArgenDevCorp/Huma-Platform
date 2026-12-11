/**
 * Home widgets fed by one portal_calendar query (today → +AGENDA_DAYS − 1): "Agenda" (holidays and
 * colleagues' birthdays) and "Quién está fuera hoy" (same visibility rules as the calendar page).
 */
import { Link } from "@tanstack/react-router";
import { ArrowRight, Cake, CalendarDays, Flag, PartyPopper, UsersRound } from "lucide-react";
import {
  EmptyState,
  PortalCard,
  WidgetError,
  WidgetSkeleton,
} from "@/components/portal/portal-card";
import { PersonAvatar } from "@/components/portal/person-avatar";
import type { PortalCalendar } from "@/lib/directory/types";
import { calendarAgenda, fullName, outOn } from "@/lib/directory/logic";
import { useT } from "@/lib/i18n";
import { daysBetween, relativeDays, returnDay, shortDay } from "@/lib/portal/home";
import { cn } from "@/lib/utils";

type Q<T> = { data: T | undefined; isPending: boolean; isError: boolean; refetch: () => unknown };

type AgendaItem = {
  key: string;
  date: string;
  kind: "holiday" | "birthday";
  label: string;
};

const MAX_AGENDA = 5;
/** Agenda window, today included (long enough to reach the next holiday most of the year). */
export const AGENDA_DAYS = 30;

export function AgendaWidget({
  cal,
  today,
  id = "portal-agenda",
}: {
  cal: Q<PortalCalendar>;
  today: string;
  id?: string;
}) {
  const { t, lang } = useT();
  const items: AgendaItem[] = cal.data
    ? calendarAgenda(cal.data).flatMap((d) => [
        ...d.holidays.map((h) => ({
          key: `h-${h.date}`,
          date: d.date,
          kind: "holiday" as const,
          label:
            (lang === "en" ? h.nameEn : h.nameEs) ??
            (h.kind === "holiday"
              ? t("directory.calendar.holiday")
              : t("directory.calendar.nonWorking")),
        })),
        ...d.birthdays.map((b) => ({
          key: `b-${b.employeeId}`,
          date: d.date,
          kind: "birthday" as const,
          label: t("directory.calendar.birthday", { name: fullName(b) }),
        })),
      ])
    : [];
  return (
    <PortalCard
      id={id}
      icon={CalendarDays}
      title={t("portalUx.agenda.title")}
      action={
        <Link
          to="/portal/calendar"
          className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary hover:underline"
        >
          {t("portalUx.agenda.seeCalendar")}
          <ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
      }
    >
      {cal.isPending ? (
        <WidgetSkeleton rows={2} />
      ) : cal.isError ? (
        <WidgetError onRetry={() => void cal.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          compact
          icon={CalendarDays}
          title={t("portalUx.agenda.empty", { days: AGENDA_DAYS })}
        />
      ) : (
        <ul className="space-y-2.5">
          {items.slice(0, MAX_AGENDA).map((it) => {
            const d = daysBetween(today, it.date);
            return (
              <li key={it.key} className="flex items-center gap-3 text-sm">
                <span
                  className={cn(
                    "grid h-9 w-9 shrink-0 place-items-center rounded-full",
                    it.kind === "holiday"
                      ? "bg-[#dfeafa] text-[#3a1747]"
                      : "bg-[#ffe3ef] text-[#3a1747]",
                  )}
                >
                  {it.kind === "holiday" ? (
                    <Flag aria-hidden className="h-4 w-4" />
                  ) : (
                    <Cake aria-hidden className="h-4 w-4" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{it.label}</span>
                  <span className="block text-xs text-muted-foreground">
                    {shortDay(it.date, lang)} · {relativeDays(d, lang)}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </PortalCard>
  );
}

export function OutTodayWidget({
  cal,
  today,
  id = "portal-out",
}: {
  cal: Q<PortalCalendar>;
  today: string;
  id?: string;
}) {
  const { t, lang } = useT();
  if (cal.data && !cal.data.showAbsences) return null;
  // Holidays in the loaded window, so "vuelve el" skips them as well as weekends.
  const closed = new Set(
    cal.data ? calendarAgenda(cal.data).flatMap((d) => (d.holidays.length ? [d.date] : [])) : [],
  );
  const out = cal.data
    ? [...outOn(cal.data, today)].sort((a, b) => fullName(a).localeCompare(fullName(b), "es"))
    : [];
  return (
    <PortalCard id={id} icon={UsersRound} title={t("portalUx.out.title")}>
      {cal.isPending ? (
        <WidgetSkeleton rows={2} />
      ) : cal.isError ? (
        <WidgetError onRetry={() => void cal.refetch()} />
      ) : out.length === 0 ? (
        <EmptyState compact icon={PartyPopper} title={t("portalUx.out.empty")} />
      ) : (
        <div className="space-y-3">
          <ul className="space-y-2.5">
            {out.slice(0, 5).map((a) => (
              <li key={`${a.employeeId}-${a.startOn}`} className="flex items-center gap-3 text-sm">
                <PersonAvatar firstName={a.firstName} lastName={a.lastName} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{fullName(a)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {t("portalUx.out.back", {
                      date: shortDay(returnDay(a.endOn, closed), lang),
                    })}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {out.length > 5 && (
            <Link
              to="/portal/calendar"
              className="text-sm font-semibold text-primary hover:underline"
            >
              {t("portalUx.out.more", { count: out.length - 5 })}
            </Link>
          )}
        </div>
      )}
    </PortalCard>
  );
}
