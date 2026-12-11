/**
 * PL-04 "Reabrir ingreso": undoes a cancelled hire (public.reopen_cancelled_hire). The person
 * goes back to an upcoming hire with the same date; old preboarding links stay revoked.
 */
import { useState } from "react";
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
import { useT } from "@/lib/i18n";
import { PeopleActionError, usePeopleActions } from "@/lib/people/actions";
import { useActiveOrg } from "@/lib/people/hooks";
import { peopleKeys } from "@/lib/people/queries";
import { peopleErrorCode } from "@/lib/people/types";

export type ReopenHireTarget = { id: string; name: string; hireDate: string };

export function ReopenHireDialog({
  target,
  onClose,
}: {
  target: ReopenHireTarget | null;
  onClose: () => void;
}) {
  const { t, lang } = useT();
  const actions = usePeopleActions();
  const { orgId } = useActiveOrg();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    if (!target || busy) return;
    setBusy(true);
    try {
      await actions.reopenHire({ id: target.id, name: target.name });
    } catch (e) {
      const code = e instanceof PeopleActionError ? e.code : peopleErrorCode(e);
      toast.error(t(`people.errors.${code}`));
      // Someone else already reopened it (or it is gone): show the current state.
      if (code === "invalid_transition" || code === "not_found") {
        void queryClient.invalidateQueries({ queryKey: peopleKeys.all(orgId) });
        onClose();
      }
      return;
    } finally {
      setBusy(false);
    }
    toast.success(t("people.reopenHire.done", { name: target.name }));
    onClose();
  };

  const date = target
    ? new Date(`${target.hireDate}T12:00:00Z`).toLocaleDateString(
        lang === "en" ? "en-GB" : "es-AR",
        { timeZone: "UTC" },
      )
    : "";
  return (
    <Dialog open={!!target} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("people.reopenHire.title", { name: target?.name ?? "" })}</DialogTitle>
          <DialogDescription>{t("people.reopenHire.description", { date })}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {t("people.reopenHire.back")}
          </Button>
          <Button disabled={busy} onClick={() => void confirm()}>
            {t("people.reopenHire.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
