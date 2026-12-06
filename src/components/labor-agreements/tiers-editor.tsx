/** Seniority scale of an agreement (decision 12): tiers with their own unit. */
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n";
import type { VacationTier } from "@/lib/labor-agreements/types";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-sm disabled:opacity-60";

export function TiersEditor({
  tiers,
  onChange,
  disabled,
}: {
  tiers: VacationTier[];
  onChange: (tiers: VacationTier[]) => void;
  disabled?: boolean;
}) {
  const { t } = useT();
  const set = (i: number, patch: Partial<VacationTier>) =>
    onChange(tiers.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <div className="space-y-2">
      <div className="hidden grid-cols-[1fr_1fr_1fr_auto] gap-2 text-xs text-muted-foreground sm:grid">
        <span>{t("laborAgreements.editor.tierFrom")}</span>
        <span>{t("laborAgreements.editor.tierDays")}</span>
        <span>{t("laborAgreements.editor.tierUnit")}</span>
        <span className="w-9" />
      </div>
      {tiers.map((tier, i) => (
        <div
          key={i}
          className="grid grid-cols-1 gap-2 rounded-md border p-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:border-0 sm:p-0"
        >
          <Input
            type="number"
            min={0}
            max={60}
            aria-label={`${t("laborAgreements.editor.tierFrom")} ${i + 1}`}
            value={tier.minYears}
            disabled={disabled || i === 0}
            onChange={(e) => set(i, { minYears: Number(e.target.value) })}
          />
          <Input
            type="number"
            min={0.5}
            max={60}
            step={0.5}
            aria-label={`${t("laborAgreements.editor.tierDays")} ${i + 1}`}
            value={tier.days}
            disabled={disabled}
            onChange={(e) => set(i, { days: Number(e.target.value) })}
          />
          <select
            className={selectClass}
            aria-label={`${t("laborAgreements.editor.tierUnit")} ${i + 1}`}
            value={tier.unit}
            disabled={disabled}
            onChange={(e) => set(i, { unit: e.target.value as VacationTier["unit"] })}
          >
            <option value="calendar">{t("laborAgreements.editor.units.calendar")}</option>
            <option value="business">{t("laborAgreements.editor.units.business")}</option>
          </select>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={t("laborAgreements.editor.removeTier")}
            disabled={disabled || tiers.length <= 1 || i === 0}
            onClick={() => onChange(tiers.filter((_, j) => j !== i))}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="gap-1.5"
        disabled={disabled || tiers.length >= 10}
        onClick={() => {
          const last = tiers[tiers.length - 1];
          onChange([
            ...tiers,
            {
              minYears: (last?.minYears ?? 0) + 5,
              days: last?.days ?? 14,
              unit: last?.unit ?? "calendar",
            },
          ]);
        }}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden /> {t("laborAgreements.editor.addTier")}
      </Button>
    </div>
  );
}
