/**
 * Batch detail (decisions 26, 27, 38, 41, 54 and 55): paginated rows with filters, row and bulk
 * actions, missing employees, CSV export. IP and user agent of the timeline only with edit
 * (the database returns them null otherwise). Table on desktop, cards on mobile.
 */
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Download, Loader2, RefreshCw } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n";
import { useCatalog } from "@/lib/admin/hooks";
import { useActiveOrg, useModuleAccess } from "@/lib/people/hooks";
import { rosterQueryOptions } from "@/lib/people/queries";
import { toFormData } from "@/lib/files/to-form-data";
import {
  cancelPayslipBatchFn,
  cancelPayslipFn,
  listPayslipEventsFn,
  markPayslipSignedOfflineFn,
  reissuePayslipLinkFn,
  reissuePayslipLinksFn,
  remindPayslipFn,
  remindPayslipRecipientsFn,
  replacePayslipItemFn,
  removePayslipItemFn,
  resumePayslipBatchSendFn,
  retryPayslipItemsFn,
  voidPayslipItemFn,
} from "@/lib/payslips.functions";
import {
  downloadPayslip,
  downloadPayslipCsv,
  payslipErrorKey,
  usePayslipMutation,
  usePayslipsAvailable,
} from "@/lib/payslips/hooks";
import {
  missingPayslipEmployeesQueryOptions,
  PAYSLIP_PAGE_SIZE,
  payslipBatchQueryOptions,
  payslipItemsQueryOptions,
  payslipSettingsQueryOptions,
} from "@/lib/payslips/queries";
import { PAYSLIP_STATUS_FILTERS, type PayslipItemFilter } from "@/lib/payslips/schemas";
import {
  complianceRatio,
  itemActions,
  itemDisplayStatus,
  splitBulkCancel,
} from "@/lib/payslips/status";
import type { PayslipEventRow, PayslipItemRow } from "@/lib/payslips/types";

type Dialogs =
  | { kind: "timeline"; row: PayslipItemRow }
  | { kind: "cancel"; row: PayslipItemRow }
  | { kind: "void"; row: PayslipItemRow }
  | { kind: "replace"; row: PayslipItemRow }
  | { kind: "offline"; row: PayslipItemRow }
  | { kind: "cancelBatch" }
  /** Bulk cancel of the selected payslips not viewed yet (viewed ones need a reason, one by one). */
  | { kind: "cancelBulk"; rows: PayslipItemRow[]; viewed: number }
  | null;

function StatusBadge({ row }: { row: PayslipItemRow }) {
  const { t } = useT();
  const status = itemDisplayStatus(row);
  return (
    <span className="space-x-1">
      <Badge variant={status === "declined" || status === "failed" ? "destructive" : "outline"}>
        {t(`payslips.status.${status}`)}
      </Badge>
      {row.overdue && <Badge variant="secondary">{t("payslips.status.overdue")}</Badge>}
      {row.errorCode && (
        <span className="text-xs text-muted-foreground">
          {t(`payslips.itemErrors.${row.errorCode}`)}
        </span>
      )}
    </span>
  );
}

export function BatchDetail({ batchId }: { batchId: string }) {
  const { t, lang } = useT();
  const { orgId } = useActiveOrg();
  const access = useModuleAccess();
  const { canEdit, enabled } = usePayslipsAvailable();
  const writable = canEdit && enabled;
  const canRecords = access.records === "edit";
  const [filter, setFilter] = useState<PayslipItemFilter>({ status: "all" });
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [dialog, setDialog] = useState<Dialogs>(null);
  const download = (id: string, kind: "payslip" | "evidence" | "offline") =>
    void downloadPayslip(id, kind).catch((e) => toast.error(t(payslipErrorKey(e))));
  // Company CUIT: never taken for the employee's CUIL in a replacement file (decision 14).
  const settingsQ = useQuery({ ...payslipSettingsQueryOptions(orgId), enabled: writable });
  const batchQ = useQuery(payslipBatchQueryOptions(orgId, batchId));
  const itemsQ = useQuery(payslipItemsQueryOptions(orgId, batchId, filter, page));
  const missingQ = useQuery(missingPayslipEmployeesQueryOptions(orgId, batchId));
  const catalog = useCatalog();
  const roster = useQuery(rosterQueryOptions(orgId));
  const leaders = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of roster.data?.rows ?? [])
      if (r.managerId && r.managerName) m.set(r.managerId, r.managerName);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [roster.data]);

  const act = usePayslipMutation(async (fn: () => Promise<unknown>) => fn());
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await act.mutateAsync(fn);
      toast.success(t(ok));
      return true;
    } catch (error) {
      toast.error(t(payslipErrorKey(error)));
      return false;
    }
  };

  // Bulk cancel: one call per payslip, one summary toast, the bar disabled meanwhile.
  const [bulkBusy, setBulkBusy] = useState(false);
  const busy = bulkBusy || act.isPending;
  const cancelMany = async (list: PayslipItemRow[], viewed: number) => {
    setBulkBusy(true);
    let done = 0;
    let failed = 0;
    let lastError: unknown;
    try {
      for (const r of list) {
        try {
          await act.mutateAsync(() => cancelPayslipFn({ data: { itemId: r.id } }));
          done += 1;
        } catch (error) {
          failed += 1;
          lastError = error;
        }
      }
    } finally {
      setBulkBusy(false);
    }
    if (done > 0) toast.success(t("payslips.bulk.cancelledCount", { count: done }));
    if (viewed > 0) toast.warning(t("payslips.bulk.viewedSkipped", { count: viewed }));
    if (failed > 0) {
      toast.error(t("payslips.bulk.cancelFailed", { count: failed }), {
        description: t(payslipErrorKey(lastError)),
      });
    }
    setSelected(new Set());
    return true;
  };

  const batch = batchQ.data?.batch;
  const rows = itemsQ.data?.rows ?? [];
  const total = itemsQ.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAYSLIP_PAGE_SIZE));
  const selectedRows = rows.filter((r) => selected.has(r.id));

  if (batchQ.error) {
    return (
      <Card role="alert" className="p-8 text-center text-destructive">
        {t(payslipErrorKey(batchQ.error))}
      </Card>
    );
  }
  if (!batch) return <Loader2 className="mx-auto size-6 animate-spin" />;
  const ratio = complianceRatio(batch.stats);
  const failedIds = rows.filter((r) => itemActions(r).retry).map((r) => r.id);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const rowActions = (r: PayslipItemRow) => {
    const a = itemActions(r);
    const rid = r.recipientId ?? "";
    return (
      <div className="flex flex-wrap justify-end gap-1">
        {a.download && (
          <Button size="sm" variant="ghost" onClick={() => download(rid, "payslip")}>
            {t("payslips.actions.download")}
          </Button>
        )}
        {/* Evidence and paper scan carry IP and browser: payslips:edit (decision 32). */}
        {canEdit && a.evidence && (
          <Button size="sm" variant="ghost" onClick={() => download(rid, "evidence")}>
            {t("payslips.actions.evidence")}
          </Button>
        )}
        {canEdit && a.paper && (
          <Button size="sm" variant="ghost" onClick={() => download(rid, "offline")}>
            {t("payslips.actions.paper")}
          </Button>
        )}
        {r.recipientId && (
          <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "timeline", row: r })}>
            {t("payslips.actions.timeline")}
          </Button>
        )}
        {writable && a.remind && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              run(() => remindPayslipFn({ data: { recipientId: rid } }), "payslips.toast.reminded")
            }
          >
            {t("payslips.actions.remind")}
          </Button>
        )}
        {writable && a.reissue && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              run(
                () => reissuePayslipLinkFn({ data: { recipientId: rid } }),
                "payslips.toast.reissued",
              )
            }
          >
            {t("payslips.actions.reissue")}
          </Button>
        )}
        {writable && a.replace && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setDialog({ kind: "replace", row: r })}
          >
            {t("payslips.actions.replace")}
          </Button>
        )}
        {writable && canRecords && a.offline && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setDialog({ kind: "offline", row: r })}
          >
            {t("payslips.actions.offline")}
          </Button>
        )}
        {writable && a.cancel && (
          <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "cancel", row: r })}>
            {t("payslips.actions.cancel")}
          </Button>
        )}
        {writable && canRecords && a.void && (
          <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "void", row: r })}>
            {t("payslips.actions.void")}
          </Button>
        )}
        {writable && a.retry && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              run(
                () => retryPayslipItemsFn({ data: { batchId, itemIds: [r.id] } }),
                "payslips.toast.retried",
              )
            }
          >
            {t("payslips.actions.retry")}
          </Button>
        )}
        {writable && a.remove && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              run(() => removePayslipItemFn({ data: { itemId: r.id } }), "payslips.toast.removed")
            }
          >
            {t("payslips.actions.remove")}
          </Button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold">{batch.label}</h2>
            <p className="text-sm text-muted-foreground">
              {t(`payslips.kinds.${batch.kind}`)} · {t(`payslips.batchStatus.${batch.status}`)}
              {batch.dueDate ? ` · ${t("payslips.detail.due", { date: batch.dueDate })}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() =>
                void downloadPayslipCsv(batchId).catch((e) => toast.error(t(payslipErrorKey(e))))
              }
            >
              <Download className="mr-1 size-4" /> {t("payslips.actions.exportCsv")}
            </Button>
            {writable && batch.status !== "cancelled" && (
              <Button asChild variant="outline">
                <Link to="/dashboard/payslips/new" search={{ batch: batchId }}>
                  {t("payslips.actions.addMore")}
                </Link>
              </Button>
            )}
            {writable && batch.status !== "cancelled" && (
              <Button variant="ghost" onClick={() => setDialog({ kind: "cancelBatch" })}>
                {t("payslips.actions.cancelBatch")}
              </Button>
            )}
          </div>
        </div>
        {batch.paused && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 rounded border border-amber-300 bg-amber-50 p-3 text-sm"
          >
            {t("payslips.detail.paused")}
            {writable && (
              <Button
                size="sm"
                onClick={() =>
                  run(
                    () => resumePayslipBatchSendFn({ data: { batchId } }),
                    "payslips.toast.resumed",
                  )
                }
              >
                {t("payslips.actions.resume")}
              </Button>
            )}
          </div>
        )}
        {batch.stats.waitingScan > 0 && (
          <p className="text-sm text-muted-foreground">
            {t("payslips.detail.waitingScan", { count: batch.stats.waitingScan })}
          </p>
        )}
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4 lg:grid-cols-8">
          {(
            [
              ["total", batch.stats.total],
              ["pending", batch.stats.pending],
              ["expired", batch.stats.expired],
              ["signed", batch.stats.signed],
              ["declined", batch.stats.declined],
              ["signedOffline", batch.stats.signedOffline],
              ["cancelled", batch.stats.cancelled],
              ["failed", batch.stats.failed],
            ] as const
          ).map(([k, v]) => (
            <div key={k}>
              <dt className="text-muted-foreground">{t(`payslips.kpi.${k}`)}</dt>
              <dd className="text-lg font-bold">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm">
          {ratio === null
            ? t("payslips.panel.noBase")
            : t("payslips.panel.compliance", { pct: Math.round(ratio * 100) })}
          {batch.stats.voided > 0 &&
            ` · ${t("payslips.detail.voided", { count: batch.stats.voided })}`}
        </p>
      </Card>

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap gap-2">
          <select
            aria-label={t("payslips.filters.status")}
            className="h-9 rounded-md border bg-background px-2 text-sm"
            value={filter.status}
            onChange={(e) => {
              setFilter({ ...filter, status: e.target.value as PayslipItemFilter["status"] });
              setPage(0);
            }}
          >
            {PAYSLIP_STATUS_FILTERS.map((s) => (
              <option key={s} value={s}>
                {t(`payslips.filters.${s}`)}
              </option>
            ))}
          </select>
          <select
            aria-label={t("payslips.filters.department")}
            className="h-9 rounded-md border bg-background px-2 text-sm"
            value={filter.departmentId ?? ""}
            onChange={(e) => {
              setFilter({ ...filter, departmentId: e.target.value || undefined });
              setPage(0);
            }}
          >
            <option value="">{t("payslips.filters.allDepartments")}</option>
            {(catalog.data?.departments ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            aria-label={t("payslips.filters.location")}
            className="h-9 rounded-md border bg-background px-2 text-sm"
            value={filter.locationId ?? ""}
            onChange={(e) => {
              setFilter({ ...filter, locationId: e.target.value || undefined });
              setPage(0);
            }}
          >
            <option value="">{t("payslips.filters.allLocations")}</option>
            {(catalog.data?.locations ?? []).map((l) => (
              <option key={l.id} value={l.id}>
                {l.city}
              </option>
            ))}
          </select>
          <select
            aria-label={t("payslips.filters.leader")}
            className="h-9 rounded-md border bg-background px-2 text-sm"
            value={filter.managerId ?? ""}
            onChange={(e) => {
              setFilter({ ...filter, managerId: e.target.value || undefined });
              setPage(0);
            }}
          >
            <option value="">{t("payslips.filters.allLeaders")}</option>
            {leaders.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setFilter({ ...filter, search: search.trim() || undefined });
              setPage(0);
            }}
          >
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("payslips.filters.search")}
              aria-label={t("payslips.filters.search")}
              className="w-48"
            />
            <Button type="submit" variant="outline">
              {t("payslips.filters.apply")}
            </Button>
          </form>
        </div>

        {writable && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">
              {t("payslips.bulk.selected", { count: selectedRows.length })}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !selectedRows.some((r) => itemActions(r).remind)}
              onClick={async () => {
                const ids = selectedRows
                  .filter((r) => itemActions(r).remind)
                  .map((r) => r.recipientId as string);
                if (
                  await run(
                    () => remindPayslipRecipientsFn({ data: { batchId, recipientIds: ids } }),
                    "payslips.toast.reminded",
                  )
                )
                  setSelected(new Set());
              }}
            >
              {t("payslips.bulk.remind")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !selectedRows.some((r) => itemDisplayStatus(r) === "expired")}
              onClick={async () => {
                const ids = selectedRows
                  .filter((r) => itemDisplayStatus(r) === "expired")
                  .map((r) => r.recipientId as string);
                if (
                  await run(
                    () => reissuePayslipLinksFn({ data: { batchId, recipientIds: ids } }),
                    "payslips.toast.reissued",
                  )
                )
                  setSelected(new Set());
              }}
            >
              {t("payslips.bulk.reissue")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy || !selectedRows.some((r) => itemActions(r).cancel)}
              onClick={() => {
                // A viewed payslip needs a reason (decision 54): left for the row dialog.
                const { rows, viewed } = splitBulkCancel(selectedRows);
                if (rows.length === 0) {
                  toast.warning(t("payslips.bulk.viewedSkipped", { count: viewed }));
                  return;
                }
                // Irreversible, like the row action: confirm with the count first.
                setDialog({ kind: "cancelBulk", rows, viewed });
              }}
            >
              {t("payslips.bulk.cancel")}
            </Button>
            {failedIds.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  run(
                    () => retryPayslipItemsFn({ data: { batchId, itemIds: failedIds } }),
                    "payslips.toast.retried",
                  )
                }
              >
                <RefreshCw className="mr-1 size-4" />{" "}
                {t("payslips.bulk.retryFailed", { count: failedIds.length })}
              </Button>
            )}
          </div>
        )}

        {itemsQ.isLoading ? (
          <Loader2 className="mx-auto size-6 animate-spin" />
        ) : rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {batch.stats.total === 0
              ? t("payslips.detail.noItems")
              : t("payslips.detail.noMatches")}
          </p>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    {writable && <th className="w-8 p-2" />}
                    <th className="p-2">{t("payslips.detail.colEmployee")}</th>
                    <th className="p-2">{t("payslips.detail.colStatus")}</th>
                    <th className="p-2">{t("payslips.detail.colSent")}</th>
                    <th className="p-2">{t("payslips.detail.colViewed")}</th>
                    <th className="p-2 text-right">{t("payslips.review.colActions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t align-top">
                      {writable && (
                        <td className="p-2">
                          <Checkbox
                            aria-label={r.fullName}
                            checked={selected.has(r.id)}
                            onCheckedChange={() => toggle(r.id)}
                          />
                        </td>
                      )}
                      <td className="p-2">
                        <div className="font-medium">{r.fullName}</div>
                        <div className="text-xs text-muted-foreground">
                          {r.fileNumber !== null ? `#${r.fileNumber} ` : ""}
                          {r.departmentName ?? ""}
                        </div>
                      </td>
                      <td className="p-2">
                        <StatusBadge row={r} />
                        {r.declineReason && (
                          <div className="mt-1 text-xs text-muted-foreground">
                            “{r.declineReason}”
                          </div>
                        )}
                      </td>
                      <td className="p-2">{r.sentOn ?? "—"}</td>
                      <td className="p-2">{r.linkViewedAt ? r.linkViewedAt.slice(0, 10) : "—"}</td>
                      <td className="p-2">{rowActions(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="space-y-2 md:hidden">
              {rows.map((r) => (
                <li key={r.id} className="space-y-2 rounded border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-medium">{r.fullName}</div>
                      <div className="text-xs text-muted-foreground">
                        {r.fileNumber !== null ? `#${r.fileNumber} ` : ""}
                        {r.departmentName ?? ""}
                      </div>
                    </div>
                    {writable && (
                      <Checkbox
                        aria-label={r.fullName}
                        checked={selected.has(r.id)}
                        onCheckedChange={() => toggle(r.id)}
                      />
                    )}
                  </div>
                  <StatusBadge row={r} />
                  {rowActions(r)}
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between text-sm">
              <Button variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>
                {t("payslips.detail.prev")}
              </Button>
              <span>{t("payslips.detail.page", { page: page + 1, pages })}</span>
              <Button
                variant="ghost"
                disabled={page + 1 >= pages}
                onClick={() => setPage(page + 1)}
              >
                {t("payslips.detail.next")}
              </Button>
            </div>
          </>
        )}
      </Card>

      <Card className="p-4">
        <details>
          <summary className="cursor-pointer font-medium">
            {t("payslips.review.missing", { count: missingQ.data?.rows.length ?? 0 })}
          </summary>
          <ul className="mt-2 max-h-60 overflow-y-auto text-sm">
            {(missingQ.data?.rows ?? []).map((m) => (
              <li key={m.employeeId}>
                {m.fullName} {m.fileNumber !== null ? `#${m.fileNumber}` : ""}
                {!m.hasEmail ? ` · ${t("payslips.warnings.no_email")}` : ""}
              </li>
            ))}
          </ul>
        </details>
      </Card>

      <ActionDialogs
        dialog={dialog}
        onClose={() => setDialog(null)}
        batchId={batchId}
        lang={lang}
        run={run}
        cancelMany={cancelMany}
        canSeeNetwork={canEdit}
        taxId={settingsQ.data?.taxId ?? null}
      />
    </div>
  );
}

function ActionDialogs({
  dialog,
  onClose,
  batchId,
  lang,
  run,
  cancelMany,
  canSeeNetwork,
  taxId,
}: {
  dialog: Dialogs;
  onClose: () => void;
  batchId: string;
  lang: string;
  run: (fn: () => Promise<unknown>, ok: string) => Promise<boolean>;
  cancelMany: (rows: PayslipItemRow[], viewed: number) => Promise<boolean>;
  canSeeNetwork: boolean;
  taxId: string | null;
}) {
  const { t } = useT();
  const [reason, setReason] = useState("");
  const [file, setFile] = useState<File | null>(null);
  // Replacement: CUILs printed in the chosen file (null while reading) and, when there is
  // none, the reviewer's explicit confirmation of a manual assignment.
  const [found, setFound] = useState<string[] | null>(null);
  const [manualOk, setManualOk] = useState(false);
  const row = dialog && "row" in dialog ? dialog.row : null;
  const events = useQuery({
    queryKey: ["payslips", "events", row?.recipientId],
    queryFn: () => listPayslipEventsFn({ data: { recipientId: row?.recipientId as string } }),
    enabled: dialog?.kind === "timeline" && !!row?.recipientId,
  });
  const close = () => {
    setReason("");
    setFile(null);
    setFound(null);
    setManualOk(false);
    onClose();
  };
  const pickFile = (f: File | null) => {
    setFile(f);
    setFound(null);
    setManualOk(false);
    if (f && dialog?.kind === "replace") void detectCuils(f, taxId).then(setFound);
  };
  // One CUIL: checked 1:1 by the server. None: manual, only after confirming. Several: blocked
  // (it is not one person's payslip).
  const replaceOk =
    dialog?.kind !== "replace" ||
    (found !== null && (found.length === 1 || (found.length === 0 && manualOk)));
  const needsReason = dialog?.kind === "void" || (dialog?.kind === "cancel" && !!row?.linkViewedAt);
  const reasonOk = !needsReason || (reason.trim().length >= 3 && reason.trim().length <= 500);

  // One submission at a time: a double click must not send the action twice (the ref, because
  // two clicks can land before the disabled state renders).
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const submit = async () => {
    if (!dialog || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    try {
      await submitDialog(dialog);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };
  const submitDialog = async (dialog: NonNullable<Dialogs>) => {
    let ok = false;
    if (dialog.kind === "cancelBulk") {
      ok = await cancelMany(dialog.rows, dialog.viewed);
    } else if (dialog.kind === "cancelBatch") {
      ok = await run(
        () => cancelPayslipBatchFn({ data: { batchId } }),
        "payslips.toast.batchCancelled",
      );
    } else if (dialog.kind === "cancel") {
      ok = await run(
        () =>
          cancelPayslipFn({ data: { itemId: dialog.row.id, reason: reason.trim() || undefined } }),
        "payslips.toast.cancelled",
      );
    } else if (dialog.kind === "void") {
      ok = await run(
        () => voidPayslipItemFn({ data: { itemId: dialog.row.id, reason: reason.trim() } }),
        "payslips.toast.voided",
      );
    } else if (dialog.kind === "offline" && file && dialog.row.recipientId) {
      const form = toFormData({ recipientId: dialog.row.recipientId }, file);
      ok = await run(() => markPayslipSignedOfflineFn({ data: form }), "payslips.toast.offline");
    } else if (dialog.kind === "replace" && file && replaceOk && found) {
      const cuil = found.length === 1 ? found[0] : null;
      const form = toFormData(
        {
          itemId: dialog.row.id,
          method: cuil ? "cuil_confirmed" : "manual",
          cuil: cuil ?? undefined,
          source: cuil ? "text" : undefined,
        },
        new File([file], "recibo.pdf", { type: "application/pdf" }),
      );
      ok = await run(() => replacePayslipItemFn({ data: form }), "payslips.toast.replaced");
    }
    if (ok) close();
  };

  if (!dialog) return null;
  const title = t(`payslips.dialogs.${dialog.kind}.title`);
  return (
    <Dialog open onOpenChange={(v) => !v && close()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {row?.fullName ? `${row.fullName} · ` : ""}
            {dialog.kind === "cancelBulk"
              ? t("payslips.dialogs.cancelBulk.body", { count: dialog.rows.length })
              : t(`payslips.dialogs.${dialog.kind}.hint`)}
          </DialogDescription>
        </DialogHeader>
        {dialog.kind === "timeline" ? (
          <ul className="max-h-80 space-y-2 overflow-y-auto text-sm">
            {(events.data?.events ?? []).map((e: PayslipEventRow, i) => (
              <li key={i} className="border-b pb-1">
                <div className="font-medium">{t(`documents.detail.event.${e.type}`)}</div>
                <div className="text-xs text-muted-foreground">
                  {new Date(e.occurredAt).toLocaleString(lang === "en" ? "en-US" : "es-AR")}
                  {e.actorName ? ` · ${e.actorName}` : ""}
                  {canSeeNetwork && e.ip ? ` · ${e.ip}` : ""}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="space-y-3">
            {dialog.kind === "cancelBulk" && dialog.viewed > 0 && (
              <p className="text-sm text-muted-foreground">
                {t("payslips.dialogs.cancelBulk.viewed", { count: dialog.viewed })}
              </p>
            )}
            {dialog.kind === "cancel" && row?.linkViewedAt && (
              <p role="alert" className="text-sm text-destructive">
                {t("payslips.dialogs.cancel.viewedWarning")}
              </p>
            )}
            {(dialog.kind === "void" || dialog.kind === "cancel") && (
              <div className="space-y-1">
                <Label htmlFor="ps-dialog-reason" required={needsReason}>
                  {t("payslips.dialogs.reason")}
                </Label>
                <Textarea
                  id="ps-dialog-reason"
                  aria-required={needsReason || undefined}
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
            )}
            {(dialog.kind === "replace" || dialog.kind === "offline") && (
              <Input
                type="file"
                accept={dialog.kind === "replace" ? ".pdf,application/pdf" : ".pdf,image/*"}
                aria-label={t("payslips.dialogs.file")}
                onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
              />
            )}
            {dialog.kind === "replace" && file && found !== null && found.length > 1 && (
              <p role="alert" className="text-sm text-destructive">
                {t("payslips.dialogs.replace.multipleCuils")}
              </p>
            )}
            {dialog.kind === "replace" && file && found !== null && found.length === 0 && (
              <label className="flex items-start gap-2 text-sm">
                <Checkbox
                  checked={manualOk}
                  onCheckedChange={(v) => setManualOk(v === true)}
                  aria-label={t("payslips.dialogs.replace.confirmManual")}
                />
                <span>{t("payslips.dialogs.replace.confirmManual")}</span>
              </label>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            {t("payslips.actions.close")}
          </Button>
          {dialog.kind !== "timeline" && (
            <Button
              variant={
                dialog.kind === "cancelBatch" ||
                dialog.kind === "cancelBulk" ||
                dialog.kind === "void"
                  ? "destructive"
                  : "default"
              }
              disabled={
                submitting ||
                !reasonOk ||
                !replaceOk ||
                ((dialog.kind === "replace" || dialog.kind === "offline") && !file)
              }
              onClick={submit}
            >
              {t("payslips.dialogs.confirm")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Person CUILs printed in a replacement file (the company CUIT excluded), to keep the 1:1
 * server check. An unreadable file gives none (manual, after confirming).
 */
async function detectCuils(file: File, taxId: string | null): Promise<string[]> {
  try {
    const { loadPdfJs, textOfPdf } = await import("@/lib/payslips/client/pdf-text");
    const { pageIdentifiers } = await import("@/lib/payslips/client/identifiers");
    const pages = await textOfPdf(await loadPdfJs(), new Uint8Array(await file.arrayBuffer()));
    return [...new Set(pages.flatMap((p) => pageIdentifiers(p, taxId, null).cuils))];
  } catch {
    return [];
  }
}
