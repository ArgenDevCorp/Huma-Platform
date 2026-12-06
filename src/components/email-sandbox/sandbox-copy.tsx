/** "Simulado" badge and the rendered copy of a mail the org sandbox did not send. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useT } from "@/lib/i18n";
import { useEmailSandboxCopy } from "@/lib/email-sandbox/hooks";

export function SimulatedBadge({ outboxId }: { outboxId: string }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const copy = useEmailSandboxCopy(open ? outboxId : null);
  return (
    <>
      <span className="inline-block rounded-md bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-900 dark:bg-sky-950 dark:text-sky-100">
        {t("settings.emailSandbox.simulated")}
      </span>
      <Button
        size="sm"
        variant="link"
        className="h-auto px-1 text-[11px]"
        onClick={() => setOpen(true)}
      >
        {t("settings.emailSandbox.viewCopy")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{copy.data?.subject || t("settings.emailSandbox.simulated")}</DialogTitle>
            <DialogDescription>{t("settings.emailSandbox.copyDescription")}</DialogDescription>
          </DialogHeader>
          {copy.isLoading && <p className="text-sm text-muted-foreground">…</p>}
          {copy.error && (
            <p className="text-sm text-muted-foreground">
              {t("settings.emailSandbox.copyMissing")}
            </p>
          )}
          {copy.data && (
            <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 text-xs">
              {copy.data.text}
            </pre>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
