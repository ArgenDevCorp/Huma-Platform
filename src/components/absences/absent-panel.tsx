/**
 * Inicio "Ausentes" panel (decision 25): computed on the server with the organization's
 * timezone. Without absences:view every absence reads "Ausente" (decision 22).
 */
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { CalendarOff } from "lucide-react";
import { Card } from "@/components/ui/card";
import { useT } from "@/lib/i18n";
import { useAbsentPanel } from "@/lib/absences/hooks";
import { ABSENT_PERIODS, type AbsentPeriod } from "@/lib/absences/types";
import { useModuleAccess, useOrgCatalog } from "@/lib/people/hooks";
import { cn } from "@/lib/utils";
import { absenceTypeLabel, formatDay, NativeSelect, TypeDot } from "./shared";

/** Who may see the panel: home:view plus absences or calendar view. */
export function canSeeAbsentPanel(access: ReturnType<typeof useModuleAccess>): boolean {
  return access.home !== "none" && (access.absences !== "none" || access.calendar !== "none");
}

export function AbsentPanel() {
  const { t, lang } = useT();
  const access = useModuleAccess();
  const catalog = useOrgCatalog();
  const [period, setPeriod] = useState<AbsentPeriod>("today");
  const [department, setDepartment] = useState<string>("");
  const { data, isError } = useAbsentPanel(period, department || null);
  const items = data?.items ?? null;

  return (
    <Card className="p-5" id="absences">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center bg-celeste text-ciruela">
            <CalendarOff className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg">{t("absences.home.title")}</h2>
            <p className="text-xs text-muted-foreground">
              {items ? `${items.length} · ` : ""}
              {t("absences.home.hint")}
            </p>
          </div>
        </div>
        {access.absences !== "none" && (
          <Link
            to="/dashboard/absences"
            className="text-xs font-semibold text-primary hover:underline"
          >
            {t("absences.home.all")} →
          </Link>
        )}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("absences.home.title")} className="flex gap-1">
          {ABSENT_PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={period === p}
              onClick={() => setPeriod(p)}
              className={cn(
                "rounded-sm px-3 py-1.5 text-xs font-semibold transition-colors",
                period === p ? "bg-ciruela text-lima" : "bg-muted text-muted-foreground",
              )}
            >
              {t(`absences.home.periods.${p}`)}
            </button>
          ))}
        </div>
        <NativeSelect
          aria-label={t("absences.filters.department")}
          className="h-8 w-auto"
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
        >
          <option value="">{t("absences.home.allDepartments")}</option>
          {catalog.departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      {isError && !data ? (
        <p
          role="alert"
          className="rounded-2xl border border-dashed border-border p-4 text-center text-sm text-destructive"
        >
          {t("absences.home.loadError")}
        </p>
      ) : items === null ? (
        <div className="h-16 animate-pulse rounded-2xl bg-muted/60" />
      ) : items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
          {t("absences.home.empty")}
        </p>
      ) : (
        <ul className="max-h-96 space-y-2 overflow-y-auto">
          {items.map((a) => (
            <li
              key={a.id}
              className="flex items-center gap-3 rounded-md border border-border bg-card p-3"
            >
              <TypeDot color={a.type?.color ?? null} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{a.employeeName}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {absenceTypeLabel(t, a.type)} · {a.departmentName}
                </span>
              </span>
              <span className="shrink-0 rounded-sm bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                {a.startOn === a.endOn
                  ? formatDay(a.startOn, lang)
                  : `${formatDay(a.startOn, lang)} – ${formatDay(a.endOn, lang)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
