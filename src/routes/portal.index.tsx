import { createFileRoute, useRouteContext } from "@tanstack/react-router";
import { WidgetError, WidgetSkeleton } from "@/components/portal/portal-card";
import { ActionWidget } from "@/components/portal/widgets/action-widget";
import {
  AGENDA_DAYS,
  AgendaWidget,
  OutTodayWidget,
} from "@/components/portal/widgets/calendar-widgets";
import { HomeHero } from "@/components/portal/widgets/home-hero";
import { LinksWidget, MyInfoWidget } from "@/components/portal/widgets/info-widgets";
import { NewsWidget } from "@/components/portal/widgets/news-widget";
import { VacationWidget } from "@/components/portal/widgets/vacation-widget";
import { usePortalOverview } from "@/lib/absence-requests/hooks";
import { usePortalCalendar } from "@/lib/directory/hooks";
import { portalViewerListed } from "@/lib/directory/logic";
import { DEFAULT_TIMEZONE, addDays, orgToday } from "@/lib/org-today";
import { usePortalMe, usePortalTasks } from "@/lib/portal/hooks";
import type { PortalMe } from "@/lib/portal/types";

export const Route = createFileRoute("/portal/")({
  component: PortalHome,
});

/**
 * Portal home dashboard: hero with quick actions, then "Requiere tu acción" and news in the main
 * column and vacation, who is out, agenda, my info and company links on the side. Every widget
 * loads and fails on its own.
 */
function PortalHome() {
  const { portalOrgId } = useRouteContext({ from: "/portal" });
  const orgId = portalOrgId ?? "";
  const me = usePortalMe(orgId);

  if (me.isPending) {
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="h-36 animate-pulse rounded-2xl bg-primary/10 motion-reduce:animate-none" />
        <WidgetSkeleton rows={4} />
      </div>
    );
  }
  if (me.isError || !me.data) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-border bg-card p-6">
        <WidgetError onRetry={() => void me.refetch()} />
      </div>
    );
  }
  return <Dashboard orgId={orgId} me={me.data} logoUrl={me.data.organization.logoUrl} />;
}

function Dashboard({
  orgId,
  me,
  logoUrl,
}: {
  orgId: string;
  me: PortalMe;
  logoUrl: string | null;
}) {
  const tz = me.organization.timezone || DEFAULT_TIMEZONE;
  const today = orgToday(tz);
  const listed = portalViewerListed(me, today);
  const overview = usePortalOverview(orgId, Number(today.slice(0, 4)));
  const tasks = usePortalTasks(orgId);
  // One calendar read for the agenda and who is out (not for viewers who are not listed yet).
  const cal = usePortalCalendar(listed ? orgId : "", today, addDays(today, AGENDA_DAYS - 1));
  const o = overview.data;
  const canRequestVacation = !!o?.canRequest && o.types.some((t) => t.selfService === "request");
  const canNotice = !!o?.canRequest && o.types.some((t) => t.selfService === "notice");

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <HomeHero
        firstName={me.firstName}
        lastName={me.lastName}
        orgName={me.organization.name}
        logoUrl={logoUrl}
        timeZone={tz}
        today={today}
        canRequestVacation={canRequestVacation}
        canNotice={canNotice}
        pendingApprovals={me.pendingApprovals}
      />
      {/*
        Mobile order: actions → vacation → who is out → agenda → news → my info → links.
        Desktop: actions, news, agenda + my info in the main column; vacation, who is out and
        links on the side. The few widgets placed differently are rendered once per layout; the
        hidden copy is display:none (out of the accessibility tree) and shares the query cache.
      */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-8">
          <ActionWidget
            today={today}
            timeZone={tz}
            pendingApprovals={me.pendingApprovals}
            tasks={tasks}
            overview={overview}
          />
          <div className="space-y-6 lg:hidden">
            <VacationWidget overview={overview} id="portal-vacation-m" hideCta />
            {listed && <OutTodayWidget cal={cal} today={today} id="portal-out-m" />}
            {listed && <AgendaWidget cal={cal} today={today} id="portal-agenda-m" />}
          </div>
          {listed && <NewsWidget orgId={orgId} today={today} timeZone={tz} />}
          <div className="hidden gap-6 lg:grid lg:grid-cols-2">
            {listed && <AgendaWidget cal={cal} today={today} />}
            <MyInfoWidget me={me} today={today} />
          </div>
        </div>
        <aside className="min-w-0 space-y-6 lg:col-span-4">
          <div className="hidden space-y-6 lg:block">
            <VacationWidget overview={overview} />
            {listed && <OutTodayWidget cal={cal} today={today} />}
          </div>
          <div className="lg:hidden">
            <MyInfoWidget me={me} today={today} id="portal-info-m" />
          </div>
          <LinksWidget orgId={orgId} />
        </aside>
      </div>
    </div>
  );
}
