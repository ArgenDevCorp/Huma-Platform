/**
 * Coverage panel of an absence (B18, decision 22): caused / worsened ranges, key dates, a strip
 * with one square per day (same buckets and breach mark as the map) and the team line. Reused by
 * the B14 approval screens (T6b, variant "compact").
 */
import { AlertTriangle, Loader2 } from "lucide-react";
import { useT } from "@/lib/i18n";
import { BUCKET_CLASS, bucketFor } from "@/lib/coverage/heatmap";
import { summarizeImpact, type DayRange } from "@/lib/coverage/impact";
import type { CoverageImpact as Impact } from "@/lib/coverage/types";
import { cn } from "@/lib/utils";

export function formatRanges(ranges: DayRange[], lang: string): string {
  const f = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", timeZone: "UTC" });
  const d = (iso: string) => f.format(new Date(`${iso}T00:00:00Z`));
  return ranges.map((r) => (r.from === r.to ? d(r.from) : `${d(r.from)}–${d(r.to)}`)).join(", ");
}

export function CoverageImpact({
  impact,
  isLoading,
  isError,
  variant = "full",
  unavailableKey = "coverageCheck.unavailable",
}: {
  impact: Impact | null | undefined;
  isLoading: boolean;
  isError: boolean;
  variant?: "full" | "compact";
  /** Text when the check fails (the approval screens say "decide", not "save"). */
  unavailableKey?: string;
}) {
  const { t, lang } = useT();
  if (isError) {
    return (
      <div
        className="rounded-md border border-dashed p-3 text-sm text-muted-foreground"
        role="status"
      >
        {t(unavailableKey)}
      </div>
    );
  }
  if (isLoading || !impact) {
    return (
      <div
        className="flex items-center gap-2 rounded-md border p-3 text-sm text-muted-foreground"
        role="status"
      >
        <Loader2 className="h-4 w-4 animate-spin" /> {t("coverageCheck.loading")}
      </div>
    );
  }
  const s = summarizeImpact(impact);
  const department = impact.departmentName ?? "";
  const fmt = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const ownOff = impact.days.some((d) =>
    ["rest", "holiday", "not_started", "not_planned"].includes(d.own),
  );
  const alreadyAbsent = impact.days.some((d) => d.own === "already_absent");
  const lowestTeam = impact.team?.days
    .filter((d) => d.scheduled && d.after !== null)
    .sort((a, b) => (a.after ?? 0) / (a.scheduled ?? 1) - (b.after ?? 0) / (b.scheduled ?? 1))[0];
  const bad = impact.causedDays > 0 || impact.worsenedDays > 0;

  return (
    <div
      className={cn("space-y-2 rounded-md border p-3 text-sm", bad && "border-red-600/50")}
      role="status"
      aria-live="polite"
    >
      <div className="font-semibold">{t("coverageCheck.title")}</div>
      {s.causedRanges.length > 0 && (
        <p className="flex gap-1.5 text-red-700 dark:text-red-400">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {t("coverageCheck.caused", {
            count: impact.causedDays,
            department,
            ranges: formatRanges(s.causedRanges, lang),
          })}
        </p>
      )}
      {s.worsenedRanges.length > 0 && (
        <p className="flex gap-1.5 text-red-700 dark:text-red-400">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {t("coverageCheck.worsened", {
            count: impact.worsenedDays,
            department,
            ranges: formatRanges(s.worsenedRanges, lang),
          })}
        </p>
      )}
      {!bad && (
        <p className="text-muted-foreground">
          {impact.rule && impact.rule.enabled
            ? t("coverageCheck.ok", { department })
            : t("coverageCheck.noRule", { department })}
        </p>
      )}
      {s.blackouts.map((b) => (
        <p key={b.id} className="text-amber-700 dark:text-amber-400">
          {t(b.blocksThisType ? "coverageCheck.blackoutBlocks" : "coverageCheck.blackout", {
            name: b.name,
            range: formatRanges([{ from: b.startOn, to: b.endOn }], lang),
          })}
        </p>
      ))}
      {variant === "full" && impact.days.length <= 62 && (
        <div
          className="flex flex-wrap gap-0.5"
          aria-label={t("coverageCheck.strip", { department })}
        >
          {impact.days.map((d) => {
            const cell =
              d.scheduled === null || d.after === null
                ? null
                : { available: d.after, scheduled: d.scheduled, nonWorking: d.nonWorking };
            return (
              <span
                key={d.day}
                title={`${d.day}${d.pctAfter !== null ? ` · ${fmt.format(d.pctAfter)} %` : ""}`}
                className={cn(
                  "h-4 w-4 rounded-sm border",
                  cell ? BUCKET_CLASS[bucketFor(cell)] : "bg-transparent",
                  d.breach && "border-2 border-red-600",
                )}
              />
            );
          })}
        </div>
      )}
      {alreadyAbsent && <p className="text-muted-foreground">{t("coverageCheck.alreadyAbsent")}</p>}
      {variant === "full" && ownOff && (
        <p className="text-xs text-muted-foreground">{t("coverageCheck.ownOff")}</p>
      )}
      {impact.team && lowestTeam && (
        <p className="text-xs text-muted-foreground">
          {t("coverageCheck.team", {
            manager: impact.team.managerName,
            available: fmt.format(lowestTeam.after ?? 0),
            scheduled: String(lowestTeam.scheduled ?? 0),
          })}
        </p>
      )}
    </div>
  );
}
