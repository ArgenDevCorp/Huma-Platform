/**
 * "Mis vacaciones": available days large, a bar of used / pending / available, the request button
 * and my next absences. Also used (without the list) on top of "Mis solicitudes".
 */
import { Link } from "@tanstack/react-router";
import { CalendarClock, Palmtree, Plane } from "lucide-react";
import { HalfDayNote } from "@/components/absence-requests/request-bits";
import {
  EmptyState,
  PortalCard,
  WidgetError,
  WidgetSkeleton,
} from "@/components/portal/portal-card";
import { Button } from "@/components/ui/button";
import type { PortalOverview, RequestBalance } from "@/lib/absence-requests/types";
import { useT } from "@/lib/i18n";
import { shortDay } from "@/lib/portal/home";

type Q<T> = { data: T | undefined; isPending: boolean; isError: boolean; refetch: () => unknown };

/** Big number + stacked bar + legend. */
export function BalanceSummary({ balance }: { balance: RequestBalance }) {
  const { t } = useT();
  const total = Math.max(balance.entitlement + balance.carriedIn, 0);
  const used = Math.max(balance.used, 0);
  const pending = Math.max(balance.pending, 0);
  const pct = (n: number) => (total > 0 ? Math.min(100, (n / total) * 100) : 0);
  return (
    <div className="space-y-3">
      <div className="flex items-end gap-2">
        <span
          className={`text-4xl font-semibold leading-none tracking-tight tabular-nums ${balance.available < 0 ? "text-destructive" : ""}`}
        >
          {balance.available}
        </span>
        <span className="pb-0.5 text-sm text-muted-foreground">
          {t("portalUx.vacation.available", { count: balance.available })}
        </span>
      </div>
      <div
        className="flex h-2.5 overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={t("portalUx.vacation.barLabel", { used, pending, total })}
      >
        <span className="h-full bg-primary" style={{ width: `${pct(used)}%` }} />
        <span className="h-full bg-[#ff9ec7]" style={{ width: `${pct(pending)}%` }} />
      </div>
      <dl className="grid grid-cols-3 gap-2 text-xs">
        <div>
          <dt className="flex items-center gap-1.5 text-muted-foreground">
            <span aria-hidden className="h-2 w-2 rounded-full bg-primary" />
            {t("absenceRequests.balance.used")}
          </dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums">{used}</dd>
        </div>
        <div>
          <dt className="flex items-center gap-1.5 text-muted-foreground">
            <span aria-hidden className="h-2 w-2 rounded-full bg-[#ff9ec7]" />
            {t("portalUx.vacation.pending")}
          </dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums">{pending}</dd>
        </div>
        <div>
          <dt className="flex items-center gap-1.5 text-muted-foreground">
            <span aria-hidden className="h-2 w-2 rounded-full bg-muted ring-1 ring-border" />
            {t("portalUx.vacation.total")}
          </dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums">{total}</dd>
        </div>
      </dl>
    </div>
  );
}

export function VacationWidget({
  overview,
  id = "portal-vacation",
  hideCta = false,
}: {
  overview: Q<PortalOverview>;
  id?: string;
  /** The mobile home already has "Pedir vacaciones" in the hero. */
  hideCta?: boolean;
}) {
  const { t, lang } = useT();
  const o = overview.data;
  const typeName = (id: string) => {
    const ty = o?.types.find((x) => x.id === id);
    return ty
      ? ty.key
        ? t(`absences.typeKeys.${ty.key}`)
        : ty.name
      : t("absenceRequests.absence");
  };
  const canRequest = !!o?.canRequest && o.types.some((ty) => ty.selfService === "request");
  return (
    <PortalCard
      id={id}
      icon={Palmtree}
      title={
        o ? t("absenceRequests.balance.title", { year: o.year }) : t("portalUx.vacation.title")
      }
    >
      {overview.isPending ? (
        <WidgetSkeleton rows={2} />
      ) : overview.isError || !o ? (
        <WidgetError onRetry={() => void overview.refetch()} />
      ) : (
        <div className="space-y-5">
          {o.balance ? (
            <BalanceSummary balance={o.balance} />
          ) : (
            <p className="text-sm text-muted-foreground">
              {t("absenceRequests.balance.unavailable")}
            </p>
          )}
          {canRequest ? (
            hideCta ? null : (
              <Button asChild className="min-h-11 w-full">
                <Link to="/portal/requests" search={{ new: "request" }}>
                  <Plane aria-hidden />
                  {t("absenceRequests.home.requestVacation")}
                </Link>
              </Button>
            )
          ) : !o.canRequest ? (
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              {t("absenceRequests.home.disabled")}
            </p>
          ) : null}
          <div className="space-y-2 border-t border-border pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t("absenceRequests.home.upcoming")}
            </h3>
            {o.upcoming.length === 0 ? (
              <EmptyState
                compact
                icon={CalendarClock}
                title={t("absenceRequests.home.noUpcoming")}
              />
            ) : (
              <ul className="space-y-2">
                {o.upcoming.slice(0, 3).map((a) => (
                  <li key={a.id} className="flex items-center gap-3 text-sm">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-muted text-center text-[10px] font-semibold uppercase leading-tight">
                      {shortDay(a.startOn, lang)}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{typeName(a.typeId)}</span>
                      <span className="block text-xs text-muted-foreground">
                        {a.endOn !== a.startOn
                          ? t("absenceRequests.range", {
                              from: shortDay(a.startOn, lang),
                              to: shortDay(a.endOn, lang),
                            })
                          : shortDay(a.startOn, lang)}{" "}
                        <HalfDayNote halfDay={a.halfDay} />
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </PortalCard>
  );
}
