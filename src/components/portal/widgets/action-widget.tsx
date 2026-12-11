/** "Requiere tu acción": approvals, my onboarding tasks and my own requests awaiting a decision. */
import { Link } from "@tanstack/react-router";
import { CheckCircle2, ChevronRight, Clock, ListChecks, UserCheck, Zap } from "lucide-react";
import {
  EmptyState,
  PortalCard,
  WidgetError,
  WidgetSkeleton,
} from "@/components/portal/portal-card";
import type { PortalOverview } from "@/lib/absence-requests/types";
import { useT } from "@/lib/i18n";
import { actionItems, relativeDays, shortDay, type ActionItem } from "@/lib/portal/home";
import type { PortalOnboardingTask } from "@/lib/portal/tasks";
import { cn } from "@/lib/utils";

type Q<T> = { data: T | undefined; isPending: boolean; isError: boolean; refetch: () => unknown };

const MAX = 6;

export function ActionWidget({
  today,
  timeZone,
  pendingApprovals,
  tasks,
  overview,
}: {
  today: string;
  timeZone: string;
  pendingApprovals: number;
  tasks: Q<PortalOnboardingTask[]>;
  overview: Q<PortalOverview>;
}) {
  const { t } = useT();
  const loading = tasks.isPending || overview.isPending;
  const failed = tasks.isError || overview.isError;
  const items = actionItems(
    {
      pendingApprovals,
      tasks: tasks.data ?? [],
      requests: overview.data?.requests ?? [],
    },
    today,
    timeZone,
  );
  const shown = items.slice(0, MAX);
  return (
    <PortalCard
      id="portal-actions"
      icon={Zap}
      title={
        <>
          {t("portalUx.actions.title")}
          {items.length > 0 && (
            <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
              {items.length}
            </span>
          )}
        </>
      }
    >
      {loading ? (
        <WidgetSkeleton rows={2} />
      ) : failed && items.length === 0 ? (
        <WidgetError
          onRetry={() => {
            if (tasks.isError) void tasks.refetch();
            if (overview.isError) void overview.refetch();
          }}
        />
      ) : items.length === 0 ? (
        <EmptyState
          compact
          icon={CheckCircle2}
          title={t("portalUx.actions.emptyTitle")}
          body={t("portalUx.actions.emptyBody")}
        />
      ) : (
        <>
          <ul className="-mx-2 divide-y divide-border">
            {shown.map((it, i) => (
              <li key={i}>
                <ActionRow item={it} overview={overview.data} />
              </li>
            ))}
          </ul>
          {items.length > MAX && (
            <p className="pt-3 text-sm text-muted-foreground">
              {t("portalUx.actions.more", { count: items.length - MAX })}
            </p>
          )}
        </>
      )}
    </PortalCard>
  );
}

function ActionRow({ item, overview }: { item: ActionItem; overview: PortalOverview | undefined }) {
  const { t, lang } = useT();
  const row =
    "flex min-h-14 items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const icon = (I: typeof Clock, tone: string) => (
    <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full", tone)}>
      <I aria-hidden className="h-4 w-4" />
    </span>
  );
  if (item.kind === "approvals") {
    return (
      <Link to="/portal/team" className={row}>
        {icon(UserCheck, "bg-[#ffe3ef] text-[#3a1747]")}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">
            {t("portalUx.actions.approvals", { count: item.count })}
          </span>
          <span className="block text-xs text-muted-foreground">
            {t("portalUx.actions.approvalsHint")}
          </span>
        </span>
        <span className="hidden text-sm font-semibold text-primary sm:inline">
          {t("portalUx.actions.review")}
        </span>
        <ChevronRight aria-hidden className="h-4 w-4 text-muted-foreground" />
      </Link>
    );
  }
  if (item.kind === "task") {
    const { task, days } = item;
    const overdue = days !== null && days < 0;
    const when =
      days === null
        ? t("portal.tasks.noDue")
        : days === 0
          ? t("portal.tasks.dueToday")
          : overdue
            ? t("portal.tasks.overdue", { date: shortDay(task.due ?? "", lang) })
            : t("portal.tasks.due", { date: shortDay(task.due ?? "", lang) });
    return (
      <Link to="/portal/tasks" className={row}>
        {icon(ListChecks, "bg-[#f6fec7] text-[#3a1747]")}
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">
            {task.title}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {t("portalUx.actions.taskFor", { name: task.hireName })} ·{" "}
            <span className={overdue ? "font-semibold text-destructive" : undefined}>{when}</span>
          </span>
        </span>
        <ChevronRight aria-hidden className="h-4 w-4 text-muted-foreground" />
      </Link>
    );
  }
  const r = item.request;
  const ty = overview?.types.find((x) => x.id === r.typeId);
  const name = ty
    ? ty.key
      ? t(`absences.typeKeys.${ty.key}`)
      : ty.name
    : t("absenceRequests.absence");
  return (
    <Link to="/portal/requests" className={row}>
      {icon(Clock, "bg-[#dfeafa] text-[#3a1747]")}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm font-medium">
          {t("portalUx.actions.myRequest", { type: name })}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {shortDay(r.startOn, lang)}
          {r.endOn !== r.startOn ? ` – ${shortDay(r.endOn, lang)}` : ""} ·{" "}
          {t("portalUx.actions.sent", { when: relativeDays(-item.days, lang) })}
        </span>
      </span>
      <ChevronRight aria-hidden className="h-4 w-4 text-muted-foreground" />
    </Link>
  );
}
