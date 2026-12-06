/** Legend of the coverage heat map (B18, decision 20): same buckets as the grid and the strip. */
import { AlertTriangle } from "lucide-react";
import { useT } from "@/lib/i18n";
import { BUCKET_CLASS, COVERAGE_BUCKETS } from "@/lib/coverage/heatmap";
import { cn } from "@/lib/utils";

export function CoverageLegend() {
  const { t } = useT();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
      <span className="font-semibold">{t("coverage.legend.title")}</span>
      {COVERAGE_BUCKETS.map((b) => (
        <span key={b} className="inline-flex items-center gap-1.5">
          <span className={cn("inline-block h-3 w-5 rounded-sm border", BUCKET_CLASS[b])} />
          {t(`coverage.legend.${b}`)}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-flex h-3 w-5 items-center justify-center rounded-sm border-2 border-red-600">
          <AlertTriangle className="h-2.5 w-2.5 text-red-600" aria-hidden />
        </span>
        {t("coverage.legend.breach")}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block h-1.5 w-5 rounded-sm bg-amber-500" />
        {t("coverage.legend.blackout")}
      </span>
    </div>
  );
}
