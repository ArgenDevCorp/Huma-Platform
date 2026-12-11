import { createFileRoute, useRouteContext } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { translate, useT } from "@/lib/i18n";
import { humaHead } from "@/lib/page-head";
import { orgToday } from "@/lib/org-today";
import { peopleErrorCode } from "@/lib/people/types";
import { useCompletePortalTask, usePortalMe, usePortalTasks } from "@/lib/portal/hooks";
import { dueState, groupTasksByHire, type PortalOnboardingTask } from "@/lib/portal/tasks";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/portal/tasks")({
  head: () => humaHead(translate("portal.tasks.title"), translate("portal.tasks.title")),
  component: PortalTasks,
});

const fmtDay = (iso: string) => iso.split("-").reverse().join("/");

/**
 * "Mis pendientes": onboarding steps of new hires whose responsible is me (picked as person,
 * member of the area, or their referente). Marking one done is checked by the database.
 */
function PortalTasks() {
  const { t } = useT();
  const { portalOrgId } = useRouteContext({ from: "/portal" });
  const orgId = portalOrgId ?? "";
  const me = usePortalMe(orgId);
  const tasks = usePortalTasks(orgId);
  const complete = useCompletePortalTask(orgId);
  const [confirming, setConfirming] = useState<string | null>(null);
  const today = orgToday(me.data?.organization.timezone || "America/Argentina/Buenos_Aires");

  if (tasks.isPending)
    return <p className="text-sm text-muted-foreground">{t("portal.loading")}</p>;
  if (tasks.isError) {
    return (
      <div className="rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-6 text-center">
        <p className="text-sm">{t("portal.tasks.loadError")}</p>
        <button
          type="button"
          className="mt-3 text-sm font-semibold text-primary hover:underline"
          onClick={() => void tasks.refetch()}
        >
          {t("portal.retry")}
        </button>
      </div>
    );
  }
  const groups = groupTasksByHire(tasks.data);

  const markDone = (task: PortalOnboardingTask) => {
    const key = `${task.employeeId}:${task.stepId}`;
    setConfirming(key);
    complete.mutate(
      { employeeId: task.employeeId, stepId: task.stepId },
      {
        onSuccess: () => toast.success(t("portal.tasks.done", { title: task.title })),
        onError: (e) => {
          const code = peopleErrorCode(e);
          toast.error(
            t(
              code === "forbidden" || code === "not_found"
                ? "portal.tasks.notYours"
                : "portal.tasks.error",
            ),
          );
        },
        onSettled: () => setConfirming(null),
      },
    );
  };

  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("portal.tasks.title")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("portal.tasks.subtitle")}</p>
      </div>
      {groups.length === 0 ? (
        <div className="rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-6 text-center text-sm text-muted-foreground">
          {t("portal.tasks.empty")}
        </div>
      ) : (
        groups.map((g) => (
          <div
            key={g.employeeId}
            className="space-y-2 rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-4"
          >
            <div>
              <h2 className="text-base font-semibold">{g.hireName}</h2>
              {g.hireDate && (
                <p className="text-xs text-muted-foreground">
                  {t("portal.tasks.hireDate", { date: fmtDay(g.hireDate) })}
                </p>
              )}
            </div>
            <ul className="divide-y divide-border">
              {g.tasks.map((task) => {
                const state = dueState(task.due, today);
                const key = `${task.employeeId}:${task.stepId}`;
                return (
                  <li
                    key={key}
                    className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="break-words text-sm font-medium">{task.title}</p>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        {task.due ? (
                          <span
                            className={cn(
                              state === "overdue" && "font-semibold text-destructive",
                              state === "today" && "font-semibold text-foreground",
                            )}
                          >
                            {state === "overdue"
                              ? t("portal.tasks.overdue", { date: fmtDay(task.due) })
                              : state === "today"
                                ? t("portal.tasks.dueToday")
                                : t("portal.tasks.due", { date: fmtDay(task.due) })}
                          </span>
                        ) : (
                          <span>{t("portal.tasks.noDue")}</span>
                        )}
                        {task.phase && <span>· {task.phase}</span>}
                        <Badge variant="secondary" className="text-[11px] font-normal">
                          {task.via === "area"
                            ? t("portal.tasks.via.area", { area: task.area ?? "" })
                            : t(`portal.tasks.via.${task.via}`)}
                        </Badge>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full gap-1.5 sm:w-auto"
                      disabled={complete.isPending && confirming === key}
                      onClick={() => markDone(task)}
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden />
                      {t("portal.tasks.markDone")}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
