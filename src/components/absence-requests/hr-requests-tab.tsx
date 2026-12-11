/**
 * "Solicitudes" tab of the absences module (B14 T8). With absences:view everything is visible;
 * with absences:edit HR approves, rejects, reassigns and cancels (hr_override in the audit log).
 */
import { useState } from "react";
import { toast } from "sonner";
import {
  DateRange,
  formatDay,
  HalfDayNote,
  PreviewBlock,
  StatusBadge,
  TeamAround,
} from "@/components/absence-requests/request-bits";
import { CoverageImpact } from "@/components/coverage/coverage-impact";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  useErrorToast,
  useHrCancel,
  useHrContext,
  useHrDecide,
  useHrReassign,
  useHrRequests,
  useHrSettings,
} from "@/lib/absence-requests/hooks";
import { ModuleSettingsButton } from "@/components/settings/module-settings-button";
import {
  REQUEST_STATUSES,
  type HrRequestRow,
  type RequestStatus,
} from "@/lib/absence-requests/types";
import type { AbsenceType } from "@/lib/absences/types";
import { useRequestCoverage } from "@/lib/coverage/hooks";
import { needsApprovalConfirmation } from "@/lib/coverage/impact";
import { useT } from "@/lib/i18n";

type Named = { id: string; name: string };

const SELECT = "rounded-md border border-input bg-background px-2 py-1 text-sm";

export function HrRequestsTab({
  orgId,
  canEdit,
  types,
  departments,
  employees,
  openId,
  onOpenChange,
}: {
  orgId: string;
  canEdit: boolean;
  types: AbsenceType[];
  departments: Named[];
  employees: Named[];
  /**
   * The request whose dialog is open. It lives in the URL (`?tab=requests&request=<id>`, also a
   * notification's link): opening and closing go through `onOpenChange`, so closing clears it.
   */
  openId?: string;
  onOpenChange: (id: string | undefined) => void;
}) {
  const { t } = useT();
  // Portal requests start off (no row = off): say so, or the empty queue looks like "all done".
  const settings = useHrSettings(orgId);
  const [status, setStatus] = useState<RequestStatus | "">("pending");
  const [typeId, setTypeId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [approver, setApprover] = useState("");
  const filters = {
    ...(status ? { status } : {}),
    ...(typeId ? { typeId } : {}),
    ...(departmentId ? { departmentId } : {}),
    ...(approver ? { approver } : {}),
  };
  const list = useHrRequests(orgId, filters);
  const typeLabel = (r: HrRequestRow) =>
    r.typeKey ? t(`absences.typeKeys.${r.typeKey}`) : r.typeName;

  return (
    <Card className="space-y-4 p-4">
      {settings.data && !settings.data.enabled && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed p-3 text-sm"
        >
          <p className="min-w-0 flex-1 text-muted-foreground">
            {t("absenceRequestsHr.portalOff")} {!canEdit && t("absenceRequestsHr.portalOffViewer")}
          </p>
          <ModuleSettingsButton group="absences" hash="requests" />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          {t("absenceRequestsHr.filters.status")}
          <select
            className={SELECT}
            value={status}
            onChange={(e) => setStatus(e.target.value as RequestStatus | "")}
          >
            <option value="">{t("absenceRequestsHr.filters.all")}</option>
            {REQUEST_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`absenceRequests.status.${s}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          {t("absenceRequestsHr.filters.type")}
          <select className={SELECT} value={typeId} onChange={(e) => setTypeId(e.target.value)}>
            <option value="">{t("absenceRequestsHr.filters.all")}</option>
            {types.map((ty) => (
              <option key={ty.id} value={ty.id}>
                {ty.key ? t(`absences.typeKeys.${ty.key}`) : ty.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          {t("absenceRequestsHr.filters.department")}
          <select
            className={SELECT}
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
          >
            <option value="">{t("absenceRequestsHr.filters.all")}</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          {t("absenceRequestsHr.filters.approver")}
          <select className={SELECT} value={approver} onChange={(e) => setApprover(e.target.value)}>
            <option value="">{t("absenceRequestsHr.filters.all")}</option>
            <option value="hr">{t("absenceRequestsHr.filters.hrQueue")}</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {list.data && (
        <p className="text-sm font-medium">
          {list.data.hrQueue > 0
            ? t("absenceRequestsHr.hrQueue", { count: list.data.hrQueue })
            : t("absenceRequestsHr.emptyQueue")}
        </p>
      )}
      {list.isPending ? (
        <p className="text-sm text-muted-foreground">{t("absenceRequests.dialog.calculating")}</p>
      ) : list.isError ? (
        <div className="text-sm">
          <p>{t("absenceRequests.loadError")}</p>
          <Button size="sm" variant="outline" className="mt-2" onClick={() => void list.refetch()}>
            {t("absenceRequests.retry")}
          </Button>
        </div>
      ) : (list.data?.items ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("absenceRequestsHr.empty")}</p>
      ) : (
        <ul className="divide-y divide-border">
          {(list.data?.items ?? []).map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 py-3 text-left text-sm hover:bg-muted/40"
                onClick={() => onOpenChange(r.id)}
              >
                <span className="min-w-[10rem] font-medium">{r.employeeName}</span>
                <span className="min-w-[8rem]">{typeLabel(r)}</span>
                <span className="min-w-[10rem] text-muted-foreground">
                  <DateRange startOn={r.startOn} endOn={r.endOn} />
                </span>
                <StatusBadge status={r.status} />
                <span className="text-muted-foreground">
                  {r.hrQueue ? t("absenceRequestsHr.filters.hrQueue") : (r.approverName ?? "")}
                </span>
                {r.decisionVia === "email" && (
                  <Badge variant="outline">{t("absenceRequestsHr.viaEmail")}</Badge>
                )}
                {r.decidedByRecentAccount && (
                  <Badge variant="destructive">{t("absenceRequestsHr.recentAccount")}</Badge>
                )}
                {r.hasProof && <Badge variant="outline">{t("absenceRequestsHr.hasProof")}</Badge>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {openId && (
        <RequestDetail
          key={openId}
          orgId={orgId}
          id={openId}
          canEdit={canEdit}
          employees={employees}
          onClose={() => onOpenChange(undefined)}
        />
      )}
    </Card>
  );
}

function RequestDetail({
  orgId,
  id,
  canEdit,
  employees,
  onClose,
}: {
  orgId: string;
  id: string;
  canEdit: boolean;
  employees: Named[];
  onClose: () => void;
}) {
  const { t, lang } = useT();
  const ctx = useHrContext(orgId, id);
  const decide = useHrDecide(orgId);
  const reassign = useHrReassign(orgId);
  const cancel = useHrCancel(orgId);
  const onError = useErrorToast();
  const [mode, setMode] = useState<"view" | "reject" | "reassign" | "cancel" | "confirm">("view");
  const [comment, setComment] = useState("");
  const [target, setTarget] = useState("hr");
  const busy = decide.isPending || reassign.isPending || cancel.isPending;

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      toast.success(t(msg));
      onClose();
    } catch (e) {
      onError(e);
    }
  };

  const r = ctx.data?.request;
  const pending = r?.status === "pending";
  // B18 T6b: coverage of a pending request (kind "request" only, like the portal; never blocks:
  // a failed check only shows a note).
  const asksCoverage = pending && r?.kind === "request";
  const coverage = useRequestCoverage(orgId, asksCoverage ? id : null, "hr");
  const approve = (req: { id: string; version: number }) =>
    act(
      () => decide.mutateAsync({ id: req.id, decision: "approve", version: req.version }),
      "absenceRequestsHr.detail.approved",
    );
  // Wait for a check still in flight so a fast click does not skip the confirmation.
  const onApprove = async (req: { id: string; version: number }) => {
    let impact = coverage.data;
    if (asksCoverage && impact === undefined && !coverage.isError) {
      impact = (await coverage.refetch()).data;
    }
    if (needsApprovalConfirmation(impact)) setMode("confirm");
    else await approve(req);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        {!r ? (
          <p className="text-sm text-muted-foreground">
            {ctx.isError ? t("absenceRequests.loadError") : t("absenceRequests.dialog.calculating")}
          </p>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>
                {t("absenceRequestsHr.detail.title", { name: r.employeeName })}
              </DialogTitle>
              <DialogDescription className="flex flex-wrap items-center gap-2">
                <span>{r.typeKey ? t(`absences.typeKeys.${r.typeKey}`) : r.typeName}</span>
                <DateRange startOn={r.startOn} endOn={r.endOn} />
                <HalfDayNote halfDay={r.halfDay} />
                <StatusBadge status={r.status} />
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 text-sm">
              {r.notes && (
                <div>
                  <p className="font-medium">{t("absenceRequestsHr.detail.notes")}</p>
                  <p className="whitespace-pre-line">{r.notes}</p>
                </div>
              )}
              {r.hasProof && <Badge variant="outline">{t("absenceRequestsHr.hasProof")}</Badge>}
              {r.decidedByName && (
                <p>
                  {t("absenceRequestsHr.detail.decidedBy", { name: r.decidedByName })}
                  {r.decisionVia === "email" ? ` · ${t("absenceRequestsHr.viaEmail")}` : ""}
                </p>
              )}
              {r.decidedByRecentAccount && (
                <Badge variant="destructive">{t("absenceRequestsHr.recentAccount")}</Badge>
              )}
              {r.decisionComment && (
                <p>{t("absenceRequests.list.decidedComment", { comment: r.decisionComment })}</p>
              )}
              <PreviewBlock preview={ctx.data?.preview ?? null} />
              {asksCoverage && (
                <CoverageImpact
                  variant="compact"
                  impact={coverage.data}
                  isLoading={coverage.isPending}
                  isError={coverage.isError}
                  unavailableKey="coverageCheck.approveUnavailable"
                />
              )}
              {canEdit && pending && mode === "confirm" && (
                <div role="alert" className="rounded-md border border-red-600/50 p-3">
                  <p className="font-medium">{t("coverageCheck.approveConfirmTitle")}</p>
                  <p>{t("coverageCheck.approveConfirmCoverage")}</p>
                </div>
              )}
              <TeamAround team={ctx.data?.team ?? []} />
              {(ctx.data?.history ?? []).length > 0 && (
                <div>
                  <p className="font-medium">{t("absenceRequestsHr.detail.history")}</p>
                  <ul className="mt-1 space-y-1">
                    {(ctx.data?.history ?? []).map((h) => (
                      <li key={h.id} className="text-muted-foreground">
                        {formatDay(h.assignedAt.slice(0, 10), lang)} ·{" "}
                        {t(`absenceRequestsHr.detail.reason.${h.reason}`)}
                        {h.approverName ? ` · ${h.approverName}` : ""}
                        {h.onBehalfOfName
                          ? ` · ${t("absenceRequests.team.onBehalf", { name: h.onBehalfOfName })}`
                          : ""}
                        {" · "}
                        {h.endedAt
                          ? t("absenceRequestsHr.detail.ended", {
                              date: formatDay(h.endedAt.slice(0, 10), lang),
                            })
                          : t("absenceRequestsHr.detail.current")}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {canEdit && pending && mode === "reject" && (
                <div className="space-y-1">
                  <Label htmlFor="hr-reject" required>
                    {t("absenceRequestsHr.detail.rejectComment")}
                  </Label>
                  <Textarea
                    id="hr-reject"
                    value={comment}
                    maxLength={500}
                    onChange={(e) => setComment(e.target.value)}
                  />
                </div>
              )}
              {canEdit && pending && mode === "reassign" && (
                <div className="space-y-1">
                  <Label htmlFor="hr-reassign" required>
                    {t("absenceRequestsHr.detail.reassignTo")}
                  </Label>
                  <select
                    id="hr-reassign"
                    className={`${SELECT} w-full`}
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                  >
                    <option value="hr">{t("absenceRequestsHr.detail.toHrQueue")}</option>
                    {employees
                      .filter((e) => e.id !== r.employeeId)
                      .map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name}
                        </option>
                      ))}
                  </select>
                </div>
              )}
              {canEdit && mode === "cancel" && <p>{t("absenceRequestsHr.detail.cancelConfirm")}</p>}
              {canEdit && pending && !ctx.data?.canDecideAsApprover && mode === "view" && (
                <p className="text-xs text-muted-foreground">
                  {t("absenceRequestsHr.detail.overrideNote")}
                </p>
              )}
            </div>
            {canEdit && (pending || r.status === "approved") && (
              <DialogFooter className="flex-wrap gap-2">
                {mode === "view" ? (
                  <>
                    {pending && (
                      <>
                        <Button disabled={busy} onClick={() => void onApprove(r)}>
                          {t("absenceRequestsHr.detail.approve")}
                        </Button>
                        <Button variant="outline" disabled={busy} onClick={() => setMode("reject")}>
                          {t("absenceRequestsHr.detail.reject")}
                        </Button>
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() => setMode("reassign")}
                        >
                          {t("absenceRequestsHr.detail.reassign")}
                        </Button>
                      </>
                    )}
                    <Button variant="ghost" disabled={busy} onClick={() => setMode("cancel")}>
                      {t("absenceRequestsHr.detail.cancel")}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button variant="outline" disabled={busy} onClick={() => setMode("view")}>
                      {t("absenceRequestsHr.detail.back")}
                    </Button>
                    {mode === "confirm" && (
                      <Button disabled={busy} onClick={() => void approve(r)}>
                        {t("coverageCheck.approveProceed")}
                      </Button>
                    )}
                    {mode === "reject" && (
                      <Button
                        variant="destructive"
                        disabled={busy || !comment.trim()}
                        onClick={() =>
                          void act(
                            () =>
                              decide.mutateAsync({
                                id: r.id,
                                decision: "reject",
                                version: r.version,
                                comment: comment.trim(),
                              }),
                            "absenceRequestsHr.detail.rejected",
                          )
                        }
                      >
                        {t("absenceRequestsHr.detail.reject")}
                      </Button>
                    )}
                    {mode === "reassign" && (
                      <Button
                        disabled={busy}
                        onClick={() =>
                          void act(
                            () =>
                              reassign.mutateAsync({
                                id: r.id,
                                approverEmployeeId: target === "hr" ? null : target,
                              }),
                            "absenceRequestsHr.detail.reassigned",
                          )
                        }
                      >
                        {t("absenceRequestsHr.detail.reassign")}
                      </Button>
                    )}
                    {mode === "cancel" && (
                      <Button
                        variant="destructive"
                        disabled={busy}
                        onClick={() =>
                          void act(
                            () => cancel.mutateAsync(r.id),
                            "absenceRequestsHr.detail.cancelled",
                          )
                        }
                      >
                        {t("absenceRequestsHr.detail.cancel")}
                      </Button>
                    )}
                  </>
                )}
              </DialogFooter>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
