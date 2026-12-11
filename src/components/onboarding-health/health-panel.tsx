/**
 * Onboarding health panel (B20 T7). Everything here comes from `onboarding_health`: with only
 * onboarding:view the signal, reasons and autonomy arrive as null and are not shown. Answers
 * are only fetched by the detail sheet (onboarding:edit, audited).
 */
import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/lib/i18n";
import {
  useDigestMutation,
  useDigestStatus,
  useOnboardingHealth,
} from "@/lib/onboarding-health/hooks";
import { formatDays, formatPct, healthCsv } from "@/lib/onboarding-health/format";
import { formatDate } from "@/lib/people/display";
import type { HealthPerson, OnboardingHealth } from "@/lib/onboarding-health/types";
import { usePulseSettings } from "@/lib/onboarding-pulses/hooks";
import { PersonCheckins } from "./person-checkins";

function Kpi({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-black tracking-tight">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
}

function SimpleTable({
  title,
  head,
  rows,
  empty,
}: {
  title: string;
  head: string[];
  rows: ReactNode[][];
  empty: string;
}) {
  return (
    <Card className="p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                {head.map((h) => (
                  <th key={h} className="py-1 pr-3 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t">
                  {r.map((c, j) => (
                    <td key={j} className="py-1.5 pr-3">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function DigestToggle({ canEdit }: { canEdit: boolean }) {
  const { t } = useT();
  const status = useDigestStatus();
  const mutation = useDigestMutation();
  if (!status.data) return null;
  const subscribed = status.data.subscribed;
  return (
    <Card className="space-y-2 p-4 text-sm">
      <div className="flex items-center gap-3">
        <Switch
          id="digest-subscription"
          checked={subscribed}
          // Subscribing needs edit; anyone subscribed can always unsubscribe.
          disabled={mutation.isPending || (!canEdit && !subscribed)}
          onCheckedChange={(enabled) =>
            mutation.mutate(enabled, {
              onSuccess: () =>
                toast.success(
                  t(enabled ? "onboardingHealth.digest.on" : "onboardingHealth.digest.off"),
                ),
              onError: () => toast.error(t("onboardingHealth.digest.error")),
            })
          }
        />
        <Label htmlFor="digest-subscription">{t("onboardingHealth.digest.label")}</Label>
      </div>
      <p className="text-xs text-muted-foreground">{t("onboardingHealth.digest.hint")}</p>
      {status.data.recipients === 0 && (
        <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
          {t("onboardingHealth.digest.nobody")}
        </p>
      )}
    </Card>
  );
}

function download(name: string, text: string) {
  const blob = new Blob([String.fromCharCode(0xfeff) + text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function PeopleTable({
  health,
  onOpen,
}: {
  health: OnboardingHealth;
  onOpen: (p: HealthPerson) => void;
}) {
  const { t } = useT();
  const signal = health.canSeeSignal;
  return (
    <Card className="p-4">
      <h2 className="text-sm font-semibold">{t("onboardingHealth.sections.people")}</h2>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="py-1 pr-3 font-medium">{t("onboardingHealth.table.name")}</th>
              <th className="py-1 pr-3 font-medium">{t("onboardingHealth.table.department")}</th>
              <th className="py-1 pr-3 font-medium">{t("onboardingHealth.table.day")}</th>
              <th className="py-1 pr-3 font-medium">{t("onboardingHealth.table.overdue")}</th>
              <th className="py-1 pr-3 font-medium">{t("onboardingHealth.table.buddy")}</th>
              <th className="py-1 pr-3 font-medium">{t("onboardingHealth.table.pulses")}</th>
              {signal && (
                <th className="py-1 pr-3 font-medium">{t("onboardingHealth.table.attention")}</th>
              )}
            </tr>
          </thead>
          <tbody>
            {health.people.map((p) => (
              <tr key={p.employeeId} className="border-t align-top">
                <td className="py-1.5 pr-3">
                  <Link
                    to="/dashboard/people/$employeeId"
                    params={{ employeeId: p.employeeId }}
                    className="font-medium hover:underline"
                  >
                    {p.name}
                  </Link>
                </td>
                <td className="py-1.5 pr-3">
                  {p.departmentName ?? t("onboardingHealth.table.none")}
                </td>
                <td className="py-1.5 pr-3">{p.day}</td>
                <td className="py-1.5 pr-3">{p.overdueCount}</td>
                <td className="py-1.5 pr-3">
                  {p.buddyName ?? (
                    <span className="text-muted-foreground">
                      {t("onboardingHealth.table.noBuddy")}
                    </span>
                  )}
                </td>
                <td className="py-1.5 pr-3">
                  <div className="flex flex-wrap gap-1">
                    {p.pulses.map((x, i) => (
                      <Badge key={i} variant="outline" className="whitespace-nowrap font-normal">
                        {t(`onboardingPulses.audience.${x.audience}`)} {x.offsetDays}:{" "}
                        {t(`onboardingPulses.status.${x.status}`)}
                      </Badge>
                    ))}
                  </div>
                </td>
                {signal && (
                  <td className="py-1.5 pr-3">
                    {p.risk && p.risk.level !== "ok" && (
                      <div className="space-y-1">
                        <Badge variant={p.risk.level === "at_risk" ? "destructive" : "secondary"}>
                          {t(`onboardingHealth.level.${p.risk.level}`)}
                        </Badge>
                        <p className="text-xs text-muted-foreground">
                          {p.risk.reasons
                            .map((r) => t(`onboardingHealth.reasons.${r}`))
                            .join(" · ")}
                        </p>
                      </div>
                    )}
                    <Button
                      variant="link"
                      size="sm"
                      className="h-auto px-0"
                      onClick={() => onOpen(p)}
                    >
                      {t("onboardingHealth.detail.open")}
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function HealthPanel({ canEdit }: { canEdit: boolean }) {
  const { t } = useT();
  const health = useOnboardingHealth();
  const settings = usePulseSettings();
  const [detail, setDetail] = useState<HealthPerson | null>(null);

  if (health.isError) {
    return (
      <Card className="space-y-3 p-6 text-sm">
        <p className="text-muted-foreground">{t("onboardingHealth.error")}</p>
        <Button variant="outline" size="sm" onClick={() => health.refetch()}>
          {t("onboardingHealth.retry")}
        </Button>
      </Card>
    );
  }
  if (!health.data) {
    return (
      <Card className="p-6 text-sm text-muted-foreground">{t("onboardingHealth.loading")}</Card>
    );
  }
  const h = health.data;
  const k = h.kpis;
  const exportCsv = () =>
    download(
      "onboarding-health.csv",
      healthCsv(h, {
        name: t("onboardingHealth.table.name"),
        department: t("onboardingHealth.table.department"),
        hireDate: t("onboardingHealth.table.hireDate"),
        day: t("onboardingHealth.table.day"),
        overdue: t("onboardingHealth.table.overdue"),
        buddy: t("onboardingHealth.table.buddy"),
        pulses: t("onboardingHealth.table.pulses"),
      }),
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {t("onboardingHealth.window", {
            from: formatDate(h.window.from, t("payroll.locale")),
            to: formatDate(h.window.to, t("payroll.locale")),
            days: h.window.days,
          })}
        </p>
        <Button variant="outline" size="sm" onClick={exportCsv} disabled={h.people.length === 0}>
          <Download className="mr-2 h-4 w-4" aria-hidden="true" />
          {t("onboardingHealth.exportCsv")}
        </Button>
      </div>

      {settings.data && !settings.data.enabled && (
        <Card className="p-4 text-sm">
          {t("onboardingHealth.pulsesOff")}{" "}
          {canEdit && (
            <Link
              to="/dashboard/settings/onboarding"
              hash="pulses"
              className="font-medium underline"
            >
              {t("onboardingHealth.pulsesOffLink")}
            </Link>
          )}
        </Card>
      )}

      <DigestToggle canEdit={canEdit} />

      {h.people.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">{t("onboardingHealth.empty")}</Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label={t("onboardingHealth.kpis.hires")} value={k.hires} />
            <Kpi label={t("onboardingHealth.kpis.hiresWithOverdue")} value={k.hiresWithOverdue} />
            <Kpi label={t("onboardingHealth.kpis.overdueTasks")} value={k.overdueTasks} />
            <Kpi label={t("onboardingHealth.kpis.noWorkEmail")} value={k.noWorkEmail} />
            <Kpi
              label={t("onboardingHealth.kpis.responseNewHire")}
              value={formatPct(k.responseRate.new_hire)}
            />
            <Kpi
              label={t("onboardingHealth.kpis.responseBuddy")}
              value={formatPct(k.responseRate.buddy)}
            />
            <Kpi
              label={t("onboardingHealth.kpis.buddyOnTime")}
              value={formatPct(k.buddyOnTimePct)}
            />
            <Kpi
              label={t("onboardingHealth.kpis.medianDays")}
              value={formatDays(k.medianDaysToComplete)}
            />
            {k.attention && (
              <>
                <Kpi label={t("onboardingHealth.kpis.watch")} value={k.attention.watch} />
                <Kpi label={t("onboardingHealth.kpis.atRisk")} value={k.attention.atRisk} />
              </>
            )}
            <Kpi
              label={t("onboardingHealth.kpis.earlyExits")}
              value={k.earlyExits.count}
              hint={
                k.earlyExits.flaggedBefore !== null
                  ? t("onboardingHealth.kpis.flaggedBefore", { count: k.earlyExits.flaggedBefore })
                  : undefined
              }
            />
          </div>

          <PeopleTable health={h} onOpen={setDetail} />

          <div className="grid gap-4 lg:grid-cols-2">
            <SimpleTable
              title={t("onboardingHealth.sections.overdueByArea")}
              head={[
                t("onboardingHealth.table.area"),
                t("onboardingHealth.table.tasks"),
                t("onboardingHealth.table.hires"),
              ]}
              rows={h.overdueByArea.map((a) => [
                a.buddy
                  ? t("onboardingHealth.table.buddyTasks")
                  : (a.area ?? t("onboardingHealth.table.others")),
                a.count,
                a.hires,
              ])}
              empty={t("onboardingHealth.table.nothing")}
            />
            <SimpleTable
              title={t("onboardingHealth.sections.overdueByDepartment")}
              head={[
                t("onboardingHealth.table.department"),
                t("onboardingHealth.table.tasks"),
                t("onboardingHealth.table.hires"),
              ]}
              rows={h.overdueByDepartment.map((d) => [
                d.name ?? t("onboardingHealth.table.noArea"),
                d.count,
                d.hires,
              ])}
              empty={t("onboardingHealth.table.nothing")}
            />
            <SimpleTable
              title={t("onboardingHealth.sections.timeByDepartment")}
              head={[
                t("onboardingHealth.table.department"),
                t("onboardingHealth.table.n"),
                t("onboardingHealth.table.median"),
              ]}
              rows={h.timeToComplete.byDepartment.map((d) => [
                d.name ?? t("onboardingHealth.table.noArea"),
                d.n,
                formatDays(d.median),
              ])}
              empty={t("onboardingHealth.table.nothing")}
            />
            <SimpleTable
              title={t("onboardingHealth.sections.timeByCohort")}
              head={[
                t("onboardingHealth.table.month"),
                t("onboardingHealth.table.n"),
                t("onboardingHealth.table.median"),
              ]}
              rows={h.timeToComplete.byCohort.map((c) => [c.month, c.n, formatDays(c.median)])}
              empty={t("onboardingHealth.table.nothing")}
            />
            <SimpleTable
              title={t("onboardingHealth.sections.buddies")}
              head={[
                t("onboardingHealth.table.name"),
                t("onboardingHealth.table.load"),
                t("onboardingHealth.table.compliance"),
              ]}
              rows={h.buddies.map((b) => [b.name, b.load, formatPct(b.compliancePct)])}
              empty={t("onboardingHealth.table.nothing")}
            />
            {h.autonomy && (
              <SimpleTable
                title={t("onboardingHealth.sections.autonomy")}
                head={[t("onboardingHealth.table.area"), t("onboardingHealth.table.hires")]}
                rows={(["by30", "by90", "notBy90", "noData"] as const).map((key) => [
                  t(`onboardingHealth.autonomy.${key}`),
                  h.autonomy?.[key] ?? 0,
                ])}
                empty={t("onboardingHealth.table.nothing")}
              />
            )}
          </div>
        </>
      )}

      <Card className="space-y-1 p-4 text-xs text-muted-foreground">
        <p className="font-semibold text-foreground">{t("onboardingHealth.limits.title")}</p>
        <p>{t("onboardingHealth.limits.tasks")}</p>
        <p>{t("onboardingHealth.limits.autonomy")}</p>
        <p>{t("onboardingHealth.limits.doneOn")}</p>
      </Card>

      {canEdit && (
        <PersonCheckins
          // Fresh row after a refetch (e.g. a revoked link leaves the pending list).
          person={
            detail ? (h.people.find((p) => p.employeeId === detail.employeeId) ?? detail) : null
          }
          onClose={() => setDetail(null)}
        />
      )}
    </div>
  );
}
