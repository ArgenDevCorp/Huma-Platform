/** Editor of an agreement's rules (decision 12) with short legal hints and the impact warning. */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n";
import { useAgreementMutations } from "@/lib/labor-agreements/hooks";
import { agreementRulesSchema } from "@/lib/labor-agreements/schemas";
import type { AgreementListItem, AgreementRules } from "@/lib/labor-agreements/types";
import { peopleErrorCode } from "@/lib/people/types";
import { TiersEditor } from "./tiers-editor";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-sm disabled:opacity-60";

function Field({
  id,
  label,
  help,
  required,
  children,
}: {
  id: string;
  label: string;
  help?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} required={required}>
        {label}
      </Label>
      {children}
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
    </div>
  );
}

export function AgreementEditor({
  agreement,
  canEdit,
  onClose,
}: {
  agreement: AgreementListItem | null;
  canEdit: boolean;
  onClose: () => void;
}) {
  const { t } = useT();
  const { upsert } = useAgreementMutations();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [notes, setNotes] = useState("");
  const [rules, setRules] = useState<AgreementRules | null>(null);

  useEffect(() => {
    if (!agreement) return;
    setName(agreement.name);
    setCode(agreement.code ?? "");
    setNotes(agreement.notes ?? "");
    setRules(agreement.rules);
  }, [agreement]);

  const affected = agreement ? Object.values(agreement.counts).reduce((s, n) => s + n, 0) : 0;
  const set = (patch: Partial<AgreementRules>) => setRules((r) => (r ? { ...r, ...patch } : r));
  const disabled = !canEdit || upsert.isPending;

  const save = () => {
    if (!agreement || !rules) return;
    const parsed = agreementRulesSchema.safeParse(rules);
    if (!parsed.success || !name.trim()) {
      toast.error(t("laborAgreements.editor.invalid"));
      return;
    }
    upsert.mutate(
      {
        id: agreement.id,
        version: agreement.version,
        patch: {
          ...parsed.data,
          name: name.trim(),
          code: code.trim() || null,
          notes: notes.trim() || null,
        },
      },
      {
        onSuccess: () => {
          toast.success(t("laborAgreements.editor.saved"));
          onClose();
        },
        onError: (err) => toast.error(t(`people.errors.${peopleErrorCode(err)}`)),
      },
    );
  };

  return (
    <Dialog open={agreement !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {t(canEdit ? "laborAgreements.editor.title" : "laborAgreements.editor.titleView")}
          </DialogTitle>
          <DialogDescription>{agreement?.name}</DialogDescription>
        </DialogHeader>
        {rules && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr]">
              <Field id="agr-name" label={t("laborAgreements.editor.name")} required>
                <Input
                  id="agr-name"
                  maxLength={120}
                  value={name}
                  disabled={disabled}
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>
              <Field id="agr-code" label={t("laborAgreements.editor.code")}>
                <Input
                  id="agr-code"
                  maxLength={30}
                  value={code}
                  disabled={disabled}
                  onChange={(e) => setCode(e.target.value)}
                />
              </Field>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">{t("laborAgreements.editor.tiers")}</p>
              <TiersEditor
                tiers={rules.tiers}
                disabled={disabled}
                onChange={(tiers) => set({ tiers })}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field
                id="agr-start"
                label={t("laborAgreements.editor.startRule")}
                help={t("laborAgreements.editor.startRuleHelp")}
              >
                <select
                  id="agr-start"
                  className={selectClass}
                  value={rules.startRule}
                  disabled={disabled}
                  onChange={(e) =>
                    set({ startRule: e.target.value as AgreementRules["startRule"] })
                  }
                >
                  <option value="monday">{t("laborAgreements.editor.startRules.monday")}</option>
                  <option value="any">{t("laborAgreements.editor.startRules.any")}</option>
                </select>
              </Field>
              <Field
                id="agr-notice"
                label={t("laborAgreements.editor.noticeDays")}
                help={t("laborAgreements.editor.noticeHelp")}
              >
                <Input
                  id="agr-notice"
                  type="number"
                  min={0}
                  max={180}
                  value={rules.noticeDays}
                  disabled={disabled}
                  onChange={(e) => set({ noticeDays: Number(e.target.value) })}
                />
              </Field>
              <Field
                id="agr-wstart"
                label={t("laborAgreements.editor.windowStart")}
                help={t("laborAgreements.editor.windowHelp")}
              >
                <Input
                  id="agr-wstart"
                  maxLength={5}
                  value={rules.windowStart}
                  disabled={disabled}
                  onChange={(e) => set({ windowStart: e.target.value })}
                />
              </Field>
              <Field id="agr-wend" label={t("laborAgreements.editor.windowEnd")}>
                <Input
                  id="agr-wend"
                  maxLength={5}
                  value={rules.windowEnd}
                  disabled={disabled}
                  onChange={(e) => set({ windowEnd: e.target.value })}
                />
              </Field>
              <Field id="agr-frac" label={t("laborAgreements.editor.minFraction")}>
                <Input
                  id="agr-frac"
                  type="number"
                  min={0}
                  max={60}
                  value={rules.minFractionDays}
                  disabled={disabled}
                  onChange={(e) => set({ minFractionDays: Number(e.target.value) })}
                />
              </Field>
              <Field
                id="agr-prop"
                label={t("laborAgreements.editor.proportionalDivisor")}
                help={t("laborAgreements.editor.proportionalHelp")}
              >
                <Input
                  id="agr-prop"
                  type="number"
                  min={1}
                  max={60}
                  value={rules.proportionalDivisor ?? ""}
                  disabled={disabled}
                  onChange={(e) =>
                    set({
                      proportionalDivisor: e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                />
              </Field>
              <div className="flex items-center gap-2 pt-6">
                <Switch
                  id="agr-expires"
                  checked={rules.expires}
                  disabled={disabled}
                  onCheckedChange={(v) => set({ expires: v })}
                />
                <Label htmlFor="agr-expires">{t("laborAgreements.editor.expires")}</Label>
              </div>
              <Field
                id="agr-expiry"
                label={t("laborAgreements.editor.expiryMonthDay")}
                help={t("laborAgreements.editor.expiryHelp")}
              >
                <Input
                  id="agr-expiry"
                  maxLength={5}
                  value={rules.expiryMonthDay}
                  disabled={disabled || !rules.expires}
                  onChange={(e) => set({ expiryMonthDay: e.target.value })}
                />
              </Field>
              <Field
                id="agr-carry"
                label={t("laborAgreements.editor.carryoverRatio")}
                help={t("laborAgreements.editor.carryoverHelp")}
              >
                <Input
                  id="agr-carry"
                  type="number"
                  min={0}
                  max={1}
                  step={0.0001}
                  value={rules.carryoverMaxRatio}
                  disabled={disabled}
                  onChange={(e) => set({ carryoverMaxRatio: Number(e.target.value) })}
                />
              </Field>
              <Field id="agr-nonworking" label={t("laborAgreements.editor.nonWorking")}>
                <select
                  id="agr-nonworking"
                  className={selectClass}
                  value={
                    rules.nonWorkingDaysOff === null
                      ? "company"
                      : rules.nonWorkingDaysOff
                        ? "yes"
                        : "no"
                  }
                  disabled={disabled}
                  onChange={(e) =>
                    set({
                      nonWorkingDaysOff:
                        e.target.value === "company" ? null : e.target.value === "yes",
                    })
                  }
                >
                  <option value="company">
                    {t("laborAgreements.editor.nonWorkingOptions.company")}
                  </option>
                  <option value="yes">{t("laborAgreements.editor.nonWorkingOptions.yes")}</option>
                  <option value="no">{t("laborAgreements.editor.nonWorkingOptions.no")}</option>
                </select>
              </Field>
            </div>
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium">
                {t("laborAgreements.editor.weekdays")}
              </legend>
              <div className="flex flex-wrap gap-3">
                {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                  <label key={d} className="flex items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      checked={rules.businessWeekdays.includes(d)}
                      disabled={disabled}
                      onChange={(e) =>
                        set({
                          businessWeekdays: e.target.checked
                            ? [...rules.businessWeekdays, d].sort()
                            : rules.businessWeekdays.filter((x) => x !== d),
                        })
                      }
                    />
                    {t(`laborAgreements.editor.weekdayNames.${d}`)}
                  </label>
                ))}
              </div>
            </fieldset>
            <Field id="agr-notes" label={t("laborAgreements.editor.notes")}>
              <Textarea
                id="agr-notes"
                rows={3}
                maxLength={1000}
                value={notes}
                disabled={disabled}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
            {affected > 0 && (
              <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                {t("laborAgreements.editor.impact", { count: affected })}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={onClose}>
                {t("laborAgreements.editor.cancel")}
              </Button>
              {canEdit && (
                <Button type="submit" disabled={upsert.isPending}>
                  {t("laborAgreements.editor.save")}
                </Button>
              )}
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
