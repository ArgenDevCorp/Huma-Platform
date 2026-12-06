/**
 * Detail of one group and day (B18, decision 21): the unavailable people. The absence type only
 * with absences:view (the RPC returns null otherwise); never notes or proof. "Open profile" only
 * when the caller can open Personas (B22 is merged: `/dashboard/people/$employeeId`).
 */
import { useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useT } from "@/lib/i18n";
import { useCoverageDay } from "@/lib/coverage/hooks";
import type { CoverageCell, CoverageGroupKind, CoverageRule } from "@/lib/coverage/types";
import type { CoverageBlackout } from "@/lib/coverage/types";
import { useModuleAccess } from "@/lib/people/hooks";
import { canFollowLink } from "@/lib/module-links";
import { absenceTypeLabel, TypeDot } from "@/components/absences/shared";

export type CoverageDaySelection = {
  groupId: string;
  groupName: string;
  rule: CoverageRule | null;
  cell: CoverageCell;
  blackouts: CoverageBlackout[];
};

export function ruleLabel(
  rule: CoverageRule,
  t: (k: string, v?: Record<string, string | number>) => string,
) {
  const parts: string[] = [];
  if (rule.minAvailablePct !== null)
    parts.push(t("coverage.rule.pct", { pct: rule.minAvailablePct }));
  if (rule.minAvailableCount !== null)
    parts.push(t("coverage.rule.count", { count: rule.minAvailableCount }));
  return parts.join(" · ");
}

export function CoverageDayDialog({
  kind,
  selection,
  onClose,
}: {
  kind: CoverageGroupKind;
  selection: CoverageDaySelection | null;
  onClose: () => void;
}) {
  const { t, lang } = useT();
  const navigate = useNavigate();
  const access = useModuleAccess();
  const canOpen = canFollowLink(access, "/dashboard/people");
  const day = useCoverageDay(selection?.cell.day ?? null, kind, selection?.groupId ?? null);
  const fmt = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const dateFmt = (iso: string, long = true) =>
    new Intl.DateTimeFormat(lang, {
      weekday: long ? "long" : undefined,
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    }).format(new Date(`${iso}T00:00:00Z`));

  const cell = selection?.cell;
  return (
    <Dialog open={!!selection} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[100dvh] max-w-lg overflow-y-auto max-sm:h-[100dvh] max-sm:max-w-full max-sm:rounded-none">
        {selection && cell && (
          <>
            <DialogHeader>
              <DialogTitle>
                {t("coverage.detail.title", {
                  group: selection.groupName,
                  date: dateFmt(cell.day),
                })}
              </DialogTitle>
              <DialogDescription>
                {cell.nonWorking
                  ? cell.nonWorking === "holiday"
                    ? t("coverage.detail.holiday")
                    : t("coverage.detail.nonWorking")
                  : cell.pct !== null
                    ? `${fmt.format(cell.pct)} %`
                    : ""}
              </DialogDescription>
            </DialogHeader>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-muted-foreground">{t("coverage.detail.planned")}</dt>
                <dd className="font-semibold">{cell.planned}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("coverage.detail.scheduled")}</dt>
                <dd className="font-semibold">{cell.scheduled}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("coverage.detail.available")}</dt>
                <dd className="font-semibold">{fmt.format(cell.available)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("coverage.detail.min")}</dt>
                <dd className="font-semibold">
                  {selection.rule ? ruleLabel(selection.rule, t) : t("coverage.cell.noRule")}
                </dd>
              </div>
            </dl>
            {cell.breached && <Badge variant="destructive">{t("coverage.cell.below")}</Badge>}
            {selection.blackouts.length > 0 && (
              <div className="space-y-1">
                <h3 className="text-xs font-semibold uppercase text-muted-foreground">
                  {t("coverage.detail.blackouts")}
                </h3>
                <ul className="space-y-1 text-sm">
                  {selection.blackouts.map((b) => (
                    <li key={b.id}>
                      {b.name}
                      {b.mode === "block_requests" && (
                        <span className="ml-2 text-xs text-muted-foreground">
                          ({t("coverage.calendar.blocksRequests")})
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase text-muted-foreground">
                {t("coverage.detail.unavailable")}
              </h3>
              {day.isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-label={t("coverage.loading")} />
              ) : day.isError ? (
                <div className="flex items-center gap-2 text-sm text-destructive">
                  {t("coverage.error")}
                  <Button size="sm" variant="outline" onClick={() => day.refetch()}>
                    {t("coverage.retry")}
                  </Button>
                </div>
              ) : (day.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("coverage.detail.empty")}</p>
              ) : (
                <ul className="divide-y rounded-md border">
                  {(day.data ?? []).map((p) => (
                    <li
                      key={p.employeeId}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
                    >
                      <span className="font-medium">{p.employeeName}</span>
                      <span className="flex items-center gap-2 text-muted-foreground">
                        {p.type && (
                          <span className="inline-flex items-center gap-1">
                            <TypeDot color={p.type.color} />
                            {absenceTypeLabel(t, p.type)}
                          </span>
                        )}
                        {p.status === "not_started" && p.hireDate
                          ? t("coverage.detail.notStarted", { date: dateFmt(p.hireDate, false) })
                          : p.status === "half_absent"
                            ? t("coverage.detail.halfAbsent")
                            : p.status === "holiday"
                              ? t("coverage.detail.holiday")
                              : p.type
                                ? null
                                : t("coverage.detail.absent")}
                        {canOpen && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              onClose();
                              void navigate({
                                to: "/dashboard/people/$employeeId",
                                params: { employeeId: p.employeeId },
                              });
                            }}
                          >
                            {t("coverage.detail.openRecord")}
                          </Button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {access.absences === "none" &&
                (day.data ?? []).some((p) => p.status !== "holiday") && (
                  <p className="text-xs text-muted-foreground">{t("coverage.detail.typeHidden")}</p>
                )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
