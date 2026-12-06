/** Compliance panel of the last 12 periods (decision 37). */
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plus, Settings2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useT } from "@/lib/i18n";
import { useActiveOrg } from "@/lib/people/hooks";
import { payslipErrorKey, usePayslipsAvailable } from "@/lib/payslips/hooks";
import { payslipPeriodsQueryOptions, payslipSettingsQueryOptions } from "@/lib/payslips/queries";
import { complianceRatio, sumStats } from "@/lib/payslips/status";
import type { PayslipBatch } from "@/lib/payslips/types";
import { PayslipSettingsDialog } from "./settings-dialog";

function periodLabel(period: string, lang: string) {
  const [y, m] = period.split("-").map(Number);
  const s = new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function PeriodsPanel() {
  const { t, lang } = useT();
  const { orgId } = useActiveOrg();
  const { canEdit, enabled } = usePayslipsAvailable();
  const periods = useQuery(payslipPeriodsQueryOptions(orgId));
  const settings = useQuery(payslipSettingsQueryOptions(orgId));
  const [openSettings, setOpenSettings] = useState(false);

  const byPeriod = useMemo(() => {
    const map = new Map<string, PayslipBatch[]>();
    for (const b of periods.data?.batches ?? [])
      map.set(b.period, [...(map.get(b.period) ?? []), b]);
    return [...map.entries()];
  }, [periods.data]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{t("payslips.panel.subtitle")}</p>
        {canEdit && enabled && (
          <div className="flex gap-2">
            {settings.data && (
              <Button variant="outline" onClick={() => setOpenSettings(true)}>
                <Settings2 className="mr-1 size-4" /> {t("payslips.settings.open")}
              </Button>
            )}
            <Button asChild>
              <Link to="/dashboard/payslips/new">
                <Plus className="mr-1 size-4" /> {t("payslips.panel.upload")}
              </Link>
            </Button>
          </div>
        )}
      </div>

      {periods.error && (
        <Card role="alert" className="p-6 text-center text-destructive">
          {t(payslipErrorKey(periods.error))}
        </Card>
      )}
      {!periods.isLoading && !periods.error && byPeriod.length === 0 && (
        <Card className="space-y-3 p-8 text-center text-muted-foreground">
          <p>{t("payslips.panel.empty")}</p>
          {canEdit && enabled && (
            <Button asChild>
              <Link to="/dashboard/payslips/new">{t("payslips.panel.upload")}</Link>
            </Button>
          )}
        </Card>
      )}

      {byPeriod.map(([period, batches]) => {
        const total = sumStats(batches.map((b) => b.stats));
        const ratio = complianceRatio(total);
        return (
          <Card key={period} className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">{periodLabel(period, lang)}</h2>
              <span className="text-sm text-muted-foreground">
                {ratio === null
                  ? t("payslips.panel.noBase")
                  : t("payslips.panel.compliance", { pct: Math.round(ratio * 100) })}
              </span>
            </div>
            {ratio !== null && (
              <Progress value={ratio * 100} aria-label={t("payslips.panel.complianceLabel")} />
            )}
            <ul className="divide-y">
              {batches.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    {b.status === "draft" && canEdit ? (
                      <Link
                        to="/dashboard/payslips/new"
                        search={{ batch: b.id }}
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {b.label}
                      </Link>
                    ) : (
                      <Link
                        to="/dashboard/payslips/$batchId"
                        params={{ batchId: b.id }}
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {b.label}
                      </Link>
                    )}
                    <span className="ml-2 text-xs text-muted-foreground">
                      {t(`payslips.kinds.${b.kind}`)}
                    </span>
                    <Badge variant="outline" className="ml-2">
                      {t(`payslips.batchStatus.${b.status}`)}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                    <span>{t("payslips.stats.total", { count: b.stats.total })}</span>
                    <span>{t("payslips.stats.pending", { count: b.stats.pending })}</span>
                    <span>{t("payslips.stats.expired", { count: b.stats.expired })}</span>
                    <span>{t("payslips.stats.signed", { count: b.stats.signed })}</span>
                    <span>{t("payslips.stats.declined", { count: b.stats.declined })}</span>
                    <span>
                      {t("payslips.stats.signedOffline", { count: b.stats.signedOffline })}
                    </span>
                    <span>{t("payslips.stats.cancelled", { count: b.stats.cancelled })}</span>
                    <span>{t("payslips.stats.failed", { count: b.stats.failed })}</span>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}

      {settings.data && (
        <PayslipSettingsDialog
          open={openSettings}
          onOpenChange={setOpenSettings}
          settings={settings.data.settings}
        />
      )}
    </div>
  );
}
