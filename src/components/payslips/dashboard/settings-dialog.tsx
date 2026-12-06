/** Company payslip settings (payslip_settings), inside the payslips screen (T7). */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { useT } from "@/lib/i18n";
import { savePayslipSettingsFn } from "@/lib/payslips.functions";
import { payslipErrorKey, usePayslipMutation } from "@/lib/payslips/hooks";
import type { PayslipSettings } from "@/lib/payslips/types";

const parseDays = (v: string) =>
  v
    .split(/[,\s]+/)
    .map((x) => Number(x))
    .filter((n) => Number.isInteger(n) && n > 0);

export function PayslipSettingsDialog({
  open,
  onOpenChange,
  settings,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  settings: PayslipSettings;
}) {
  const { t } = useT();
  const [form, setForm] = useState(settings);
  const [days, setDays] = useState(settings.reminderDays.join(", "));
  const [labels, setLabels] = useState(settings.fileNumberLabels.join(", "));
  useEffect(() => {
    if (!open) return;
    setForm(settings);
    setDays(settings.reminderDays.join(", "));
    setLabels(settings.fileNumberLabels.join(", "));
  }, [open, settings]);
  const save = usePayslipMutation((patch: Partial<PayslipSettings>) =>
    savePayslipSettingsFn({ data: patch }),
  );

  const submit = async () => {
    try {
      await save.mutateAsync({
        linkDays: form.linkDays,
        reminderDays: parseDays(days),
        escalateAfterDays: form.escalateAfterDays,
        sendHourLocal: form.sendHourLocal,
        matchByFileNumber: form.matchByFileNumber,
        fileNumberLabels: labels
          .split(",")
          .map((l) => l.trim())
          .filter(Boolean),
      });
      toast.success(t("payslips.settings.saved"));
      onOpenChange(false);
    } catch (error) {
      toast.error(t(payslipErrorKey(error)));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("payslips.settings.title")}</DialogTitle>
          <DialogDescription>{t("payslips.settings.hint")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="space-y-1">
            <Label htmlFor="pss-link">{t("payslips.settings.linkDays")}</Label>
            <Input
              id="pss-link"
              type="number"
              min={1}
              max={90}
              value={form.linkDays}
              onChange={(e) => setForm({ ...form, linkDays: Number(e.target.value) })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="pss-days">{t("payslips.settings.reminderDays")}</Label>
            <Input id="pss-days" value={days} onChange={(e) => setDays(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="pss-hour">{t("payslips.settings.sendHour")}</Label>
            <Input
              id="pss-hour"
              type="number"
              min={0}
              max={23}
              value={form.sendHourLocal}
              onChange={(e) => setForm({ ...form, sendHourLocal: Number(e.target.value) })}
            />
          </div>
          <div className="space-y-1">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={form.escalateAfterDays !== null}
                onCheckedChange={(v) =>
                  setForm({ ...form, escalateAfterDays: v === true ? 7 : null })
                }
              />
              {t("payslips.settings.escalate")}
            </label>
            {form.escalateAfterDays !== null && (
              <Input
                type="number"
                min={1}
                max={60}
                aria-label={t("payslips.wizard.escalateDays")}
                value={form.escalateAfterDays}
                onChange={(e) => setForm({ ...form, escalateAfterDays: Number(e.target.value) })}
              />
            )}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={form.matchByFileNumber}
              onCheckedChange={(v) => setForm({ ...form, matchByFileNumber: v === true })}
            />
            {t("payslips.settings.matchByFileNumber")}
          </label>
          {form.matchByFileNumber && (
            <div className="space-y-1">
              <Label htmlFor="pss-labels">{t("payslips.settings.labels")}</Label>
              <Input id="pss-labels" value={labels} onChange={(e) => setLabels(e.target.value)} />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("payslips.actions.close")}
          </Button>
          <Button disabled={save.isPending} onClick={submit}>
            {t("payslips.settings.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
