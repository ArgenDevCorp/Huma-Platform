import { createFileRoute, useRouteContext } from "@tanstack/react-router";
import { useState } from "react";
import { Cake, ChevronLeft, ChevronRight, Flag } from "lucide-react";
import { formatDay } from "@/components/absence-requests/request-bits";
import { PersonAvatar } from "@/components/portal/person-avatar";
import { Button } from "@/components/ui/button";
import { usePortalCalendar } from "@/lib/directory/hooks";
import {
  absencesInRange,
  absencesOutsideWindow,
  calendarAgenda,
  fullName,
  monthBounds,
  shiftMonth,
} from "@/lib/directory/logic";
import { translate, useT } from "@/lib/i18n";
import { peopleErrorCode } from "@/lib/people/types";
import { DEFAULT_TIMEZONE, orgToday } from "@/lib/org-today";
import { humaHead } from "@/lib/page-head";

export const Route = createFileRoute("/portal/calendar")({
  head: () => humaHead(translate("directory.meta.calendar"), translate("directory.meta.calendar")),
  component: PortalCalendarPage,
});

function PortalCalendarPage() {
  const { t, lang } = useT();
  const { session, portalOrgId } = useRouteContext({ from: "/portal" });
  const orgId = portalOrgId ?? "";
  const tz = session.employeeAccounts.find((a) => a.organizationId === orgId)?.organizationTimezone;
  const today = orgToday(tz || DEFAULT_TIMEZONE);
  const [month, setMonth] = useState(today.slice(0, 7));
  const { from, to } = monthBounds(month);
  const cal = usePortalCalendar(orgId, from, to);
  const monthLabel = new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${from}T12:00:00Z`));
  const weekday = (iso: string) =>
    new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
      weekday: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${iso}T12:00:00Z`));

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t("directory.calendar.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("directory.calendar.subtitle")}</p>
      </div>
      <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-2">
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("directory.calendar.prev")}
          onClick={() => setMonth((m) => shiftMonth(m, -1))}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold first-letter:uppercase" aria-live="polite">
            {monthLabel}
          </h2>
          {month !== today.slice(0, 7) && (
            <Button variant="outline" size="sm" onClick={() => setMonth(today.slice(0, 7))}>
              {t("directory.calendar.today")}
            </Button>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("directory.calendar.next")}
          onClick={() => setMonth((m) => shiftMonth(m, 1))}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      {cal.isPending ? (
        <p className="text-sm text-muted-foreground">{t("portal.loading")}</p>
      ) : cal.isError && peopleErrorCode(cal.error) === "forbidden" ? (
        <div className="rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-6 text-center">
          <p className="text-sm text-muted-foreground">{t("directory.errors.notYet")}</p>
        </div>
      ) : cal.isError || !cal.data ? (
        <div className="rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-6 text-center">
          <p className="text-sm">{t("directory.errors.load")}</p>
          <button
            type="button"
            className="mt-3 text-sm font-semibold text-primary hover:underline"
            onClick={() => void cal.refetch()}
          >
            {t("directory.errors.retry")}
          </button>
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="space-y-2 rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-5">
            <h3 className="text-sm font-semibold">{t("directory.calendar.holidays")}</h3>
            {calendarAgenda(cal.data).length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("directory.calendar.nothing")}</p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {calendarAgenda(cal.data).map((d) => (
                  <li key={d.date} className="flex gap-3 py-2">
                    <span
                      className={
                        d.date === today
                          ? "w-16 shrink-0 rounded-md bg-secondary px-1.5 font-semibold text-foreground"
                          : "w-16 shrink-0 text-muted-foreground"
                      }
                    >
                      {weekday(d.date)}
                    </span>
                    <ul className="min-w-0 space-y-1">
                      {d.holidays.map((h) => (
                        <li key={`h-${h.date}`} className="flex items-center gap-1.5">
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#dfeafa] text-[#3a1747]">
                            <Flag aria-hidden className="h-3.5 w-3.5" />
                          </span>
                          {(lang === "en" ? h.nameEn : h.nameEs) ??
                            (h.kind === "holiday"
                              ? t("directory.calendar.holiday")
                              : t("directory.calendar.nonWorking"))}
                        </li>
                      ))}
                      {d.birthdays.map((b) => (
                        <li key={`b-${b.employeeId}`} className="flex items-center gap-1.5">
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#ffe3ef] text-[#3a1747]">
                            <Cake aria-hidden className="h-3.5 w-3.5" />
                          </span>
                          {t("directory.calendar.birthday", { name: fullName(b) })}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="space-y-2 rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-5">
            <h3 className="text-sm font-semibold">{t("directory.calendar.out")}</h3>
            {!cal.data.showAbsences ? (
              <p className="text-sm text-muted-foreground">{t("directory.calendar.absencesOff")}</p>
            ) : absencesOutsideWindow(cal.data) ? (
              <p className="text-sm text-muted-foreground">
                {t("directory.calendar.absencesWindow")}
              </p>
            ) : absencesInRange(cal.data).length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("directory.calendar.noneOut")}</p>
            ) : (
              <>
                <ul className="divide-y divide-border text-sm">
                  {absencesInRange(cal.data).map((a, i) => (
                    <li
                      key={`${a.employeeId}-${a.startOn}-${i}`}
                      className="flex flex-wrap items-center justify-between gap-x-3 py-2"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <PersonAvatar firstName={a.firstName} lastName={a.lastName} size="xs" />
                        {fullName(a)}
                      </span>
                      <span className="text-muted-foreground">
                        {a.startOn === a.endOn
                          ? formatDay(a.startOn, lang)
                          : t("directory.calendar.range", {
                              from: formatDay(a.startOn, lang),
                              to: formatDay(a.endOn, lang),
                            })}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">{t("directory.calendar.privacy")}</p>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
