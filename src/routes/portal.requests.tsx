import { createFileRoute, useNavigate, useRouteContext } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { DateRange, HalfDayNote, StatusBadge } from "@/components/absence-requests/request-bits";
import { RequestDialog } from "@/components/portal/request-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { BalanceSummary } from "@/components/portal/widgets/vacation-widget";
import { Button } from "@/components/ui/button";
import {
  useCancelApproved,
  useErrorToast,
  usePortalOverview,
  useWithdrawRequest,
} from "@/lib/absence-requests/hooks";
import { REQUEST_STATUSES, type MyRequest } from "@/lib/absence-requests/types";
import { translate, useT } from "@/lib/i18n";
import { humaHead } from "@/lib/page-head";
import { BalanceGrid } from "@/components/portal/balance-grid";

const search = z.object({ new: z.enum(["request", "notice"]).optional() });

export const Route = createFileRoute("/portal/requests")({
  head: () =>
    humaHead(
      translate("absenceRequests.meta.requests"),
      translate("absenceRequests.meta.requests"),
    ),
  validateSearch: (s) => search.parse(s),
  component: PortalRequests,
});

function PortalRequests() {
  const { t } = useT();
  const { portalOrgId } = useRouteContext({ from: "/portal" });
  const orgId = portalOrgId ?? "";
  const { new: openNew } = Route.useSearch();
  const navigate = useNavigate({ from: "/portal/requests" });
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [status, setStatus] = useState<string>("");
  const overview = usePortalOverview(orgId, year);
  const [dialog, setDialog] = useState<{
    mode?: "request" | "notice";
    editing: MyRequest | null;
  } | null>(null);
  const [confirm, setConfirm] = useState<{ action: "withdraw" | "cancel"; id: string } | null>(
    null,
  );
  const withdraw = useWithdrawRequest(orgId);
  const cancel = useCancelApproved(orgId);
  const onError = useErrorToast();

  useEffect(() => {
    if (openNew && overview.data?.canRequest) {
      setDialog({ mode: openNew, editing: null });
      void navigate({ search: {}, replace: true });
    }
  }, [openNew, overview.data?.canRequest, navigate]);

  if (overview.isPending) {
    return <p className="text-sm text-muted-foreground">{t("portal.loading")}</p>;
  }
  if (overview.isError || !overview.data) {
    return (
      <div className="rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-6 text-center">
        <p className="text-sm">{t("absenceRequests.loadError")}</p>
        <Button variant="outline" className="mt-3" onClick={() => void overview.refetch()}>
          {t("absenceRequests.retry")}
        </Button>
      </div>
    );
  }
  const data = overview.data;
  const rows = data.requests.filter((r) => !status || r.status === status);
  const typeName = (id: string) => {
    const ty = data.types.find((x) => x.id === id);
    return ty
      ? ty.key
        ? t(`absences.typeKeys.${ty.key}`)
        : ty.name
      : t("absenceRequests.absence");
  };

  const onConfirm = async () => {
    if (!confirm) return;
    try {
      if (confirm.action === "withdraw") {
        await withdraw.mutateAsync(confirm.id);
        toast.success(t("absenceRequests.list.withdrawn"));
      } else {
        await cancel.mutateAsync(confirm.id);
        toast.success(t("absenceRequests.list.cancelled"));
      }
    } catch (e) {
      onError(e);
    } finally {
      setConfirm(null);
    }
  };

  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{t("absenceRequests.list.title")}</h1>
        {data.canRequest && (
          <Button onClick={() => setDialog({ editing: null })}>
            {t("absenceRequests.list.newRequest")}
          </Button>
        )}
      </div>
      {!data.canRequest && (
        <p className="text-sm text-muted-foreground">{t("absenceRequests.home.disabled")}</p>
      )}
      <div className="rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-5 sm:p-6">
        {data.balance ? <BalanceSummary balance={data.balance} /> : <BalanceGrid overview={data} />}
      </div>
      <div className="flex flex-wrap gap-3 text-sm">
        <label className="flex items-center gap-2">
          {t("absenceRequests.list.year")}
          <select
            className="rounded-md border border-input bg-background px-2 py-1"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {[thisYear + 1, thisYear, thisYear - 1, thisYear - 2].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          {t("absenceRequests.list.statusFilter")}
          <select
            className="rounded-md border border-input bg-background px-2 py-1"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">{t("absenceRequests.list.all")}</option>
            {REQUEST_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`absenceRequests.status.${s}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          {t("absenceRequests.list.empty")}
        </p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => {
            const canCancel =
              r.status === "approved" &&
              data.settings.employeeCancelApproved &&
              r.startOn > data.today;
            return (
              <li
                key={r.id}
                className="space-y-2 rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-4 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    {r.kind === "notice" ? t("absenceRequests.notice") : typeName(r.typeId)}
                  </span>
                  <StatusBadge status={r.status} />
                </div>
                <div className="flex flex-wrap gap-x-2">
                  <DateRange startOn={r.startOn} endOn={r.endOn} />
                  <HalfDayNote halfDay={r.halfDay} />
                </div>
                {r.status === "pending" && (
                  <p className="text-xs text-muted-foreground">
                    {r.hrQueue
                      ? t("absenceRequests.list.hrQueue")
                      : r.approverName
                        ? t("absenceRequests.list.approver", { name: r.approverName })
                        : null}
                  </p>
                )}
                {r.decisionComment && (
                  <p className="text-xs">
                    {t("absenceRequests.list.decidedComment", { comment: r.decisionComment })}
                  </p>
                )}
                {(r.status === "pending" || canCancel) && (
                  <div className="flex flex-wrap gap-2">
                    {r.status === "pending" && r.kind === "request" && (
                      <Button size="sm" variant="outline" onClick={() => setDialog({ editing: r })}>
                        {t("absenceRequests.list.edit")}
                      </Button>
                    )}
                    {r.status === "pending" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setConfirm({ action: "withdraw", id: r.id })}
                      >
                        {t("absenceRequests.list.withdraw")}
                      </Button>
                    )}
                    {canCancel && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setConfirm({ action: "cancel", id: r.id })}
                      >
                        {t("absenceRequests.list.cancel")}
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {dialog && (
        <RequestDialog
          open
          onOpenChange={(o) => !o && setDialog(null)}
          orgId={orgId}
          overview={data}
          editing={dialog.editing}
          initialMode={dialog.mode}
        />
      )}
      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t(
                confirm?.action === "cancel"
                  ? "absenceRequests.list.cancelConfirm"
                  : "absenceRequests.list.withdrawConfirm",
              )}
            </AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("absenceRequests.back")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void onConfirm()}>
              {t(
                confirm?.action === "cancel"
                  ? "absenceRequests.list.cancel"
                  : "absenceRequests.list.withdraw",
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
