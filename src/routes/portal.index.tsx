import { createFileRoute, Link, useRouteContext } from "@tanstack/react-router";
import { DateRange, HalfDayNote } from "@/components/absence-requests/request-bits";
import { Button } from "@/components/ui/button";
import { usePortalOverview } from "@/lib/absence-requests/hooks";
import type { PortalOverview } from "@/lib/absence-requests/types";
import { useT } from "@/lib/i18n";
import { usePortalMe, usePortalTasks } from "@/lib/portal/hooks";
import { BalanceGrid } from "@/components/portal/balance-grid";

export const Route = createFileRoute("/portal/")({
  component: PortalHome,
});

function PortalHome() {
  const { t } = useT();
  const { portalOrgId } = useRouteContext({ from: "/portal" });
  const orgId = portalOrgId ?? "";
  const me = usePortalMe(orgId);
  const year = new Date().getFullYear();
  const overview = usePortalOverview(orgId, year);
  const tasks = usePortalTasks(orgId);
  const taskCount = tasks.data?.length ?? 0;

  if (me.isPending) return <p className="text-sm text-muted-foreground">{t("portal.loading")}</p>;
  if (me.isError || !me.data) {
    return (
      <div className="rounded-md border border-border bg-card p-6 text-center">
        <p className="text-sm">{t("portal.error")}</p>
        <button
          type="button"
          className="mt-3 text-sm font-semibold text-primary hover:underline"
          onClick={() => void me.refetch()}
        >
          {t("portal.retry")}
        </button>
      </div>
    );
  }
  const data = me.data;
  return (
    <section className="space-y-4">
      <h1 className="text-2xl">{t("portal.home.hello", { name: data.firstName })}</h1>
      <div className="rounded-md border border-border bg-card p-4 text-sm">
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {data.position ? (
            <div>
              <dt className="text-xs text-muted-foreground">{t("portal.home.position")}</dt>
              <dd>{data.position}</dd>
            </div>
          ) : null}
          {data.department ? (
            <div>
              <dt className="text-xs text-muted-foreground">{t("portal.home.department")}</dt>
              <dd>{data.department}</dd>
            </div>
          ) : null}
          {data.managerName ? (
            <div>
              <dt className="text-xs text-muted-foreground">{t("portal.home.manager")}</dt>
              <dd>{data.managerName}</dd>
            </div>
          ) : null}
          <div>
            <dt className="text-xs text-muted-foreground">{t("portal.home.hireDate")}</dt>
            <dd>{data.hireDate}</dd>
          </div>
        </dl>
      </div>
      {taskCount > 0 && (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-card p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p>{t("portal.tasks.homeCount", { count: taskCount })}</p>
          <Button asChild size="sm">
            <Link to="/portal/tasks">{t("portal.tasks.homeLink")}</Link>
          </Button>
        </div>
      )}
      {overview.isPending ? (
        <p className="text-sm text-muted-foreground">{t("portal.loading")}</p>
      ) : overview.isError || !overview.data ? (
        <div className="rounded-md border border-border bg-card p-4 text-center text-sm">
          <p>{t("absenceRequests.loadError")}</p>
          <button
            type="button"
            className="mt-2 font-semibold text-primary hover:underline"
            onClick={() => void overview.refetch()}
          >
            {t("absenceRequests.retry")}
          </button>
        </div>
      ) : (
        <AbsencesCard overview={overview.data} />
      )}
    </section>
  );
}

function AbsencesCard({ overview }: { overview: PortalOverview }) {
  const { t } = useT();
  const pending = overview.requests.filter((r) => r.status === "pending").length;
  const typeName = (id: string) => {
    const ty = overview.types.find((x) => x.id === id);
    return ty ? (ty.key ? t(`absences.typeKeys.${ty.key}`) : ty.name) : null;
  };
  const hasRequest = overview.types.some((ty) => ty.selfService === "request");
  const hasNotice = overview.types.some((ty) => ty.selfService === "notice");
  return (
    <div className="space-y-4 rounded-md border border-border bg-card p-4">
      <h2 className="text-lg font-semibold">
        {t("absenceRequests.balance.title", { year: overview.year })}
      </h2>
      <BalanceGrid overview={overview} />
      {overview.canRequest ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          {hasRequest && (
            <Button asChild>
              <Link to="/portal/requests" search={{ new: "request" }}>
                {t("absenceRequests.home.requestVacation")}
              </Link>
            </Button>
          )}
          {hasNotice && (
            <Button asChild variant="outline">
              <Link to="/portal/requests" search={{ new: "notice" }}>
                {t("absenceRequests.home.reportAbsence")}
              </Link>
            </Button>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t("absenceRequests.home.disabled")}</p>
      )}
      {pending > 0 && (
        <p className="text-sm">
          {t("absenceRequests.home.pendingCount", { count: pending })}{" "}
          <Link to="/portal/requests" className="font-semibold text-primary hover:underline">
            {t("absenceRequests.home.seeRequests")}
          </Link>
        </p>
      )}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">{t("absenceRequests.home.upcoming")}</h3>
        {overview.upcoming.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("absenceRequests.home.noUpcoming")}</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {overview.upcoming.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-2">
                <span className="font-medium">
                  {typeName(a.typeId) ?? t("absenceRequests.absence")}
                </span>
                <DateRange startOn={a.startOn} endOn={a.endOn} />
                <HalfDayNote halfDay={a.halfDay} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
