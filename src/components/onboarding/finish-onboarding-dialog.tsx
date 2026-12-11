/**
 * PL-01 "Finalizar onboarding" confirmation. Says how many checklist steps are still pending
 * (they stay as they are) and what changes: the person becomes active and leaves the list.
 */
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useT } from "@/lib/i18n";

export type FinishOnboardingTarget = { id: string; name: string; pending: number };

export function FinishOnboardingDialog({
  target,
  onClose,
  onConfirm,
}: {
  target: FinishOnboardingTarget | null;
  onClose: () => void;
  /** Resolves when the server answered; the dialog closes only on success. */
  onConfirm: (target: FinishOnboardingTarget) => Promise<boolean>;
}) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  return (
    <AlertDialog open={target !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("onboarding.finish.title", { name: target?.name ?? "" })}
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              {target && target.pending > 0 ? (
                <p className="font-medium text-foreground">
                  {t("onboarding.finish.pending", { count: target.pending })}
                </p>
              ) : (
                <p>{t("onboarding.finish.allDone")}</p>
              )}
              <p>{t("onboarding.finish.effect")}</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t("onboarding.finish.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={(e) => {
              // Keep the dialog open until the server answers (no double submit).
              e.preventDefault();
              if (!target || busy) return;
              setBusy(true);
              void onConfirm(target)
                .then((ok) => ok && onClose())
                .finally(() => setBusy(false));
            }}
          >
            {t("onboarding.finish.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
