/**
 * PL-04 "Cancelar ingreso": confirmation with a required reason. Soft: the record is kept for
 * audit (it moves to Bajas as "Ingreso cancelado"), live preboarding links stop working.
 */
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { useT } from "@/lib/i18n";
import { PeopleActionError, usePeopleActions } from "@/lib/people/actions";
import { useActiveOrg } from "@/lib/people/hooks";
import { peopleKeys } from "@/lib/people/queries";
import { peopleErrorCode } from "@/lib/people/types";

export type CancelHireTarget = { id: string; name: string; hireDate: string };

const MAX_REASON = 200;

export function CancelHireDialog({
  target,
  onClose,
  onDone,
}: {
  target: CancelHireTarget | null;
  onClose: () => void;
  onDone?: () => void;
}) {
  const { t, lang } = useT();
  const actions = usePeopleActions();
  const { orgId } = useActiveOrg();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (target) setReason("");
  }, [target]);

  const trimmed = reason.trim();
  const confirm = async () => {
    if (!target || busy || !trimmed) return;
    setBusy(true);
    try {
      await actions.cancelHire({ id: target.id, name: target.name }, trimmed);
    } catch (e) {
      const code = e instanceof PeopleActionError ? e.code : peopleErrorCode(e);
      toast.error(t(`people.errors.${code}`));
      if (code === "invalid_transition" || code === "not_found")
        void queryClient.invalidateQueries({ queryKey: peopleKeys.all(orgId) });
      return;
    } finally {
      setBusy(false);
    }
    toast.success(t("people.cancelHire.done", { name: target.name }));
    onClose();
    onDone?.();
  };

  const date = target
    ? new Date(`${target.hireDate}T12:00:00Z`).toLocaleDateString(
        lang === "en" ? "en-GB" : "es-AR",
        {
          timeZone: "UTC",
        },
      )
    : "";
  return (
    <Dialog open={!!target} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("people.cancelHire.title", { name: target?.name ?? "" })}</DialogTitle>
          <DialogDescription>{t("people.cancelHire.description", { date })}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="cancel-hire-reason" required>
            {t("people.cancelHire.reason")}
          </Label>
          <Textarea
            id="cancel-hire-reason"
            value={reason}
            maxLength={MAX_REASON}
            rows={3}
            placeholder={t("people.cancelHire.reasonPlaceholder")}
            onChange={(e) => setReason(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            {t("people.cancelHire.reasonHint", { count: MAX_REASON - reason.length })}
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {t("people.cancelHire.back")}
          </Button>
          <Button variant="destructive" disabled={busy || !trimmed} onClick={() => void confirm()}>
            {t("people.cancelHire.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
