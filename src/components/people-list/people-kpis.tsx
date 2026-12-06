/** KPIs of the "Personas" list (from the roster the user already reads, decision 7). */
import { Card } from "@/components/ui/card";
import { useT } from "@/lib/i18n";
import type { PayrollModel } from "@/lib/people/model";

export function PeopleKpis({ counts }: { counts: PayrollModel["counts"] }) {
  const { t } = useT();
  const items = [
    { label: t("peopleList.kpis.current"), value: String(counts.active) },
    { label: t("peopleList.kpis.exits"), value: String(counts.exits) },
    { label: t("peopleList.kpis.historical"), value: String(counts.historical) },
    {
      label: t("peopleList.kpis.delta"),
      value: `${counts.delta >= 0 ? "+" : ""}${counts.delta}`,
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((k) => (
        <Card key={k.label} className="p-4">
          <p className="text-xs text-muted-foreground">{k.label}</p>
          <p className="mt-1 text-2xl font-bold">{k.value}</p>
        </Card>
      ))}
    </div>
  );
}
