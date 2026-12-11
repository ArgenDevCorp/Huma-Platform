/**
 * New / edit request dialog of the portal (B14 T7). The preview (days, balance after, warnings)
 * comes from the server with the same ledger the approver sees. The minimum per request blocks
 * "Send" (decision 8); the warnings never block.
 */
import { useEffect, useMemo, useState } from "react";
import { PreviewBlock } from "@/components/absence-requests/request-bits";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DateInput } from "@/components/date-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { previewMyRequestFn } from "@/lib/absence-requests.functions";
import { getRequestCoverageNoticeFn } from "@/lib/coverage.functions";
import { COVERAGE_NOTICE_MAX_DAYS, dayDiff } from "@/lib/coverage/schemas";
import type { CoverageNotice } from "@/lib/coverage/types";
import { useErrorToast, useSubmitRequest, useUpdateRequest } from "@/lib/absence-requests/hooks";
import type {
  MyRequest,
  PortalOverview,
  PortalRequestType,
  RequestPreview,
} from "@/lib/absence-requests/types";
import type { HalfDay } from "@/lib/absences/vacation-balance";
import { portalRequestWindow } from "@/lib/absences/date-window";
import { clampDate, dateBoundsError } from "@/lib/date-bounds";
import { useT } from "@/lib/i18n";
import { toast } from "sonner";

const HALF: HalfDay[] = ["none", "start", "end", "both"];

export function RequestDialog({
  open,
  onOpenChange,
  orgId,
  overview,
  editing,
  initialMode,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  overview: PortalOverview;
  editing: MyRequest | null;
  initialMode?: "request" | "notice";
}) {
  const { t } = useT();
  const onError = useErrorToast();
  const submit = useSubmitRequest(orgId);
  const update = useUpdateRequest(orgId);
  const types = useMemo(
    () =>
      overview.types.filter((ty) =>
        editing ? ty.selfService === "request" : !initialMode || ty.selfService === initialMode,
      ),
    [overview.types, editing, initialMode],
  );
  const pickDefault = () =>
    editing?.typeId ?? types.find((ty) => ty.key === "vacation")?.id ?? types[0]?.id ?? "";
  const windowFor = (ty: PortalRequestType | undefined, start: string) =>
    portalRequestWindow({
      kind: ty?.selfService === "notice" ? "notice" : "request",
      today: overview.today,
      minNoticeDays: ty?.minNoticeDays ?? 0,
      hireDate: overview.employee.hireDate,
      exitDate: overview.employee.exitDate,
      startOn: start,
    });
  // A new request opens on the first day the server accepts (today, or later with min notice),
  // so the dialog never opens already showing a date error.
  const defaultStart = (id: string) =>
    editing?.startOn ??
    clampDate(
      overview.today,
      windowFor(
        types.find((ty) => ty.id === id),
        overview.today,
      ).start,
    );
  const [typeId, setTypeId] = useState(pickDefault);
  const [startOn, setStartOn] = useState(() => defaultStart(pickDefault()));
  const [endOn, setEndOn] = useState(() => editing?.endOn ?? defaultStart(pickDefault()));
  const [halfDay, setHalfDay] = useState<HalfDay>(editing?.halfDay ?? "none");
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [preview, setPreview] = useState<RequestPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  useEffect(() => {
    if (!open) return;
    const id = pickDefault();
    setTypeId(id);
    setStartOn(defaultStart(id));
    setEndOn(editing?.endOn ?? defaultStart(id));
    setHalfDay(editing?.halfDay ?? "none");
    setNotes(editing?.notes ?? "");
    setPreview(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id]);

  const type: PortalRequestType | undefined = types.find((ty) => ty.id === typeId);
  // Same windows as private.absence_request_validate; DateInput explains them inline.
  const bounds = windowFor(type, startOn);
  const valid =
    !!type &&
    dateBoundsError(startOn, bounds.start) === null &&
    dateBoundsError(endOn, bounds.end) === null &&
    (halfDay !== "both" || endOn > startOn);

  useEffect(() => {
    if (!open || !valid) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    setLoadingPreview(true);
    const timer = setTimeout(() => {
      previewMyRequestFn({
        data: {
          request: { typeId, startOn, endOn, halfDay },
          requestId: editing?.id,
        },
      })
        .then((p) => !cancelled && setPreview(p))
        .catch(() => !cancelled && setPreview(null))
        .finally(() => !cancelled && setLoadingPreview(false));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, valid, typeId, startOn, endOn, halfDay, editing?.id]);

  // B18 T6b: generic coverage notice (key-date names and flags, no numbers nor names). Longer
  // debounce than the preview because the RPC is rate limited (60 per 10 minutes, 300 a day);
  // any error, rate_limited or portal_disabled included, just hides the notice. Only for
  // ranges of up to 62 days (the RPC rejects longer ones).
  const [notice, setNotice] = useState<CoverageNotice | null>(null);
  const asksRequest = type?.selfService === "request";
  const noticeRange = valid && dayDiff(startOn, endOn) < COVERAGE_NOTICE_MAX_DAYS;
  useEffect(() => {
    if (!open || !valid || !asksRequest || !noticeRange) {
      setNotice(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      getRequestCoverageNoticeFn({ data: { typeId, startOn, endOn, halfDay } })
        .then((n) => !cancelled && setNotice(n))
        .catch(() => !cancelled && setNotice(null));
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, valid, asksRequest, noticeRange, typeId, startOn, endOn, halfDay]);

  const min = type?.minRequestDays ?? 0;
  const belowMin = min > 0 && preview !== null && preview.days < min;
  const availableBelowMin =
    min > 0 && overview.balance !== null && overview.balance.available < min;
  const busy = submit.isPending || update.isPending;

  const onSend = async () => {
    if (!valid || !type) return;
    const request = {
      typeId,
      startOn,
      endOn,
      halfDay,
      notes: notes.trim() || undefined,
    };
    try {
      if (editing) {
        await update.mutateAsync({ id: editing.id, version: editing.version, request });
        toast.success(t("absenceRequests.dialog.saved"));
      } else {
        const out = await submit.mutateAsync(request);
        toast.success(
          t(
            out.kind === "notice"
              ? "absenceRequests.dialog.noticeSent"
              : "absenceRequests.dialog.sent",
          ),
        );
      }
      onOpenChange(false);
    } catch (e) {
      onError(e);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {t(editing ? "absenceRequests.dialog.editTitle" : "absenceRequests.dialog.newTitle")}
          </DialogTitle>
          {!overview.employee.hasManager && (
            <DialogDescription>{t("absenceRequests.dialog.noManager")}</DialogDescription>
          )}
        </DialogHeader>
        {types.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("absenceRequests.dialog.noTypes")}</p>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="req-type" required>
                {t("absenceRequests.dialog.type")}
              </Label>
              <select
                id="req-type"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={typeId}
                onChange={(e) => setTypeId(e.target.value)}
              >
                {types.map((ty) => (
                  <option key={ty.id} value={ty.id}>
                    {ty.key ? t(`absences.typeKeys.${ty.key}`) : ty.name}
                  </option>
                ))}
              </select>
              {type?.selfService === "notice" && (
                <p className="text-xs text-muted-foreground">
                  {t("absenceRequests.dialog.noticeHint")}
                </p>
              )}
              {type && type.minNoticeDays > 0 && type.selfService === "request" && (
                <p className="text-xs text-muted-foreground">
                  {t("absenceRequests.dialog.minNotice", { count: type.minNoticeDays })}
                </p>
              )}
              {min > 0 && (
                <p className="text-xs text-muted-foreground">
                  {t("absenceRequests.dialog.minDays", { count: min })}
                </p>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="req-from" required>
                  {t("absenceRequests.dialog.from")}
                </Label>
                <DateInput
                  id="req-from"
                  min={bounds.start.min}
                  max={bounds.start.max}
                  value={startOn}
                  onChange={(v) => {
                    setStartOn(v);
                    if (v > endOn) setEndOn(v);
                  }}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="req-to" required>
                  {t("absenceRequests.dialog.to")}
                </Label>
                <DateInput
                  id="req-to"
                  min={bounds.end.min}
                  max={bounds.end.max}
                  value={endOn}
                  onChange={setEndOn}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="req-half">{t("absenceRequests.halfDay.label")}</Label>
              <select
                id="req-half"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={halfDay}
                onChange={(e) => setHalfDay(e.target.value as HalfDay)}
              >
                {HALF.map((h) => (
                  <option key={h} value={h}>
                    {t(`absenceRequests.halfDay.${h}`)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="req-notes">{t("absenceRequests.dialog.notes")}</Label>
              <Textarea
                id="req-notes"
                value={notes}
                maxLength={500}
                onChange={(e) => setNotes(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {t("absenceRequests.dialog.notesHint")}
              </p>
            </div>
            {type?.requiresProof && (
              <p className="text-xs text-muted-foreground">
                {t("absenceRequests.dialog.proofLater")}
              </p>
            )}
            {loadingPreview && !preview ? (
              <p className="text-xs text-muted-foreground">
                {t("absenceRequests.dialog.calculating")}
              </p>
            ) : (
              <PreviewBlock preview={preview} />
            )}
            {notice && notice.blackouts.length > 0 && (
              <p className="text-sm text-amber-700 dark:text-amber-400">
                {t("coverageCheck.selfNotice", {
                  names: notice.blackouts.map((b) => b.name).join(", "),
                })}
              </p>
            )}
            {notice?.belowMinimum && (
              <p className="text-sm text-amber-700 dark:text-amber-400">
                {t("coverageCheck.selfBelowMinimum")}
              </p>
            )}
            {notice?.blocked && (
              <p role="alert" className="text-sm text-destructive">
                {t("coverageCheck.selfBlocked")}
              </p>
            )}
            {belowMin && (
              <p role="alert" className="text-sm text-destructive">
                {t("absenceRequests.dialog.belowMin")}
              </p>
            )}
            {availableBelowMin && (
              <p className="text-sm text-muted-foreground">
                {t("absenceRequests.dialog.belowMinBalance")}
              </p>
            )}
          </div>
        )}
        <DialogFooter>
          <Button
            onClick={() => void onSend()}
            disabled={busy || !valid || belowMin || types.length === 0}
          >
            {t(editing ? "absenceRequests.dialog.save" : "absenceRequests.dialog.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
