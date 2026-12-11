/** KPIs of the "Personas" list (from the roster the user already reads, decision 7). */
import { Card } from "@/components/ui/card";
import { useT } from "@/lib/i18n";
import type { PayrollModel } from "@/lib/people/model";

const signed = (n: number) => `${n >= 0 ? "+" : ""}${n}`;

export function PeopleKpis({ counts }: { counts: PayrollModel["counts"] }) {
  const { t } = useT();
  const items = [
    { label: t("peopleList.kpis.current"), value: String(counts.active) },
    { label: t("peopleList.kpis.exits"), value: String(counts.exits) },
    { label: t("peopleList.kpis.historical"), value: String(counts.historical) },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((k) => (
        <Card key={k.label} className="p-4">
          <p className="text-xs text-muted-foreground">{k.label}</p>
          <p className="mt-1 text-2xl font-bold">{k.value}</p>
        </Card>
      ))}
      {/* Owner decision: both comparisons, previous period and same period of the previous year. */}
      <Card className="p-4">
        <p className="text-xs text-muted-foreground">{t("peopleList.kpis.deltaTitle")}</p>
        <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1">
          <div>
            <dt className="text-[11px] leading-tight text-muted-foreground">
              {t("peopleList.kpis.deltaMonth")}
            </dt>
            <dd className="text-2xl font-bold">{signed(counts.delta)}</dd>
          </div>
          <div>
            <dt className="text-[11px] leading-tight text-muted-foreground">
              {t("peopleList.kpis.deltaYear")}
            </dt>
            {counts.deltaYear === null ? (
              <dd className="pt-1 text-xs leading-tight text-muted-foreground">
                {t("peopleList.kpis.deltaYearNoData")}
              </dd>
            ) : (
              <dd className="text-2xl font-bold">{signed(counts.deltaYear)}</dd>
            )}
          </div>
        </dl>
      </Card>
    </div>
  );
}
