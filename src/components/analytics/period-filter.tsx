import { useState } from "react";
import { format } from "date-fns";
import { enUS, es } from "date-fns/locale";
import type { DateRange } from "react-day-picker";
import { CalendarIcon, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  FIRST_PERIOD_YEAR,
  PERIOD_PRESETS,
  activePreset,
  isValidPeriod,
  nextRangeDraft,
  presetRange,
  type PeriodRange,
} from "@/lib/analytics/period";

const toDate = (iso: string) => new Date(`${iso}T12:00:00`);
const toIso = (d: Date) => d.toLocaleDateString("sv-SE");

/**
 * "Filtrar por período": one button that opens the quick presets and a range calendar. Nothing
 * changes until "Aplicar" (a half-picked range never reaches the server).
 */
export function PeriodFilter({
  value,
  today,
  onApply,
}: {
  value: PeriodRange;
  today: string;
  onApply: (range: PeriodRange) => void;
}) {
  const { t, lang } = useT();
  const locale = lang === "en" ? enUS : es;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Partial<PeriodRange>>(value);
  const [month, setMonth] = useState<Date>(() => toDate(value.to));
  const fmt = (iso: string) => format(toDate(iso), "dd MMM yyyy", { locale });
  const preset = activePreset(value, today);
  const draftPreset = isValidPeriod(draft, today) ? activePreset(draft, today) : null;
  const valid = isValidPeriod(draft, today);

  const onOpenChange = (next: boolean) => {
    if (next) {
      setDraft(value);
      setMonth(toDate(value.to));
    }
    setOpen(next);
  };
  const pickPreset = (p: (typeof PERIOD_PRESETS)[number]) => {
    const r = presetRange(p, today);
    setDraft(r);
    setMonth(toDate(r.to));
  };
  const apply = () => {
    if (!isValidPeriod(draft, today)) return;
    onApply({ from: draft.from, to: draft.to });
    setOpen(false);
  };
  const selected: DateRange | undefined = draft.from
    ? { from: toDate(draft.from), to: draft.to ? toDate(draft.to) : undefined }
    : undefined;

  return (
    <div className="flex flex-col gap-1">
      <Label className="text-xs text-muted-foreground">
        {t("analytics.filters.filterByPeriod")}
      </Label>
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            className="w-full justify-start gap-2 text-left font-normal sm:w-auto"
            aria-label={`${t("analytics.filters.filterByPeriod")}: ${preset ? `${t(`analytics.filters.presets.${preset}`)}, ` : ""}${fmt(value.from)} – ${fmt(value.to)}`}
          >
            <CalendarIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {preset ? (
                <>
                  <span className="font-medium">{t(`analytics.filters.presets.${preset}`)}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {fmt(value.from)} – {fmt(value.to)}
                  </span>
                </>
              ) : (
                `${fmt(value.from)} – ${fmt(value.to)}`
              )}
            </span>
            <ChevronDown className="ml-auto h-4 w-4 shrink-0 opacity-60" aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          collisionPadding={8}
          className="w-[min(36rem,calc(100vw-1rem))] p-0"
        >
          <div className="flex flex-col sm:flex-row">
            <div className="border-b border-border p-3 sm:w-44 sm:border-b-0 sm:border-r">
              <p className="mb-2 text-xs font-semibold text-muted-foreground">
                {t("analytics.filters.quick")}
              </p>
              <div className="flex flex-wrap gap-1.5 sm:flex-col">
                {PERIOD_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={draftPreset === p}
                    onClick={() => pickPreset(p)}
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-left text-xs font-medium transition-colors sm:rounded-md sm:text-sm",
                      draftPreset === p
                        ? "border-transparent bg-ciruela text-crema"
                        : "border-border hover:border-primary/40",
                    )}
                  >
                    {t(`analytics.filters.presets.${p}`)}
                  </button>
                ))}
              </div>
            </div>
            <div className="min-w-0 flex-1 p-3">
              <p className="text-xs text-muted-foreground">{t("analytics.filters.pickRange")}</p>
              <Calendar
                mode="range"
                selected={selected}
                month={month}
                onMonthChange={setMonth}
                // Our own click rule (nextRangeDraft) instead of the picker's: a click on a
                // complete range starts a new one.
                onSelect={(_r, clicked) => setDraft((d) => nextRangeDraft(d, toIso(clicked)))}
                captionLayout="dropdown"
                startMonth={new Date(FIRST_PERIOD_YEAR, 0, 1)}
                endMonth={toDate(today)}
                disabled={{ after: toDate(today) }}
                locale={locale}
                className="mx-auto p-0 pt-2"
              />
              <p className="mt-2 text-sm" aria-live="polite">
                <span className="text-muted-foreground">{t("analytics.filters.from")}:</span>{" "}
                <span className="font-medium">{draft.from ? fmt(draft.from) : "—"}</span>
                {" · "}
                <span className="text-muted-foreground">{t("analytics.filters.to")}:</span>{" "}
                <span className="font-medium">{draft.to ? fmt(draft.to) : "—"}</span>
              </p>
              {!valid && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("analytics.filters.invalidRange")}
                </p>
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-border p-3">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              {t("analytics.filters.cancel")}
            </Button>
            <Button size="sm" disabled={!valid} onClick={apply}>
              {t("analytics.filters.apply")}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
