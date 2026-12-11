/**
 * Home widgets fed by one portal_calendar query (today → +13 days): "Agenda" (holidays and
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
import { daysBetween, relativeDays, shortDay } from "@/lib/portal/home";
import { cn } from "@/lib/utils";

type Q<T> = { data: T | undefined; isPending: boolean; isError: boolean; refetch: () => unknown };

type AgendaItem = {
  key: string;
  date: string;
  kind: "holiday" | "birthday";
  label: string;
};

const MAX_AGENDA = 5;

export function AgendaWidget({ cal, today }: { cal: Q<PortalCalendar>; today: string }) {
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
      id="portal-agenda"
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
        <EmptyState compact icon={CalendarDays} title={t("portalUx.agenda.empty")} />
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
          <div className="flex -space-x-2" aria-hidden>
            {out.slice(0, 6).map((a) => (
              <PersonAvatar
                key={`${a.employeeId}-${a.startOn}`}
                firstName={a.firstName}
                lastName={a.lastName}
                ring
              />
            ))}
            {out.length > 6 && (
              <span className="grid h-9 w-9 place-items-center rounded-full bg-muted text-xs font-semibold ring-2 ring-card">
                +{out.length - 6}
              </span>
            )}
          </div>
          <ul className="space-y-2">
            {out.slice(0, 5).map((a) => (
              <li
                key={`${a.employeeId}-${a.startOn}`}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <span className="truncate font-medium">{fullName(a)}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {a.endOn === today
                    ? t("portalUx.out.onlyToday")
                    : t("portalUx.out.until", { date: shortDay(a.endOn, lang) })}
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
