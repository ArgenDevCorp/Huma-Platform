import type { PortalOverview } from "@/lib/absence-requests/types";
import { useT } from "@/lib/i18n";

/** Vacation balance of the portal: entitled, used, pending and available (decision 12). */
export function BalanceGrid({ overview }: { overview: PortalOverview }) {
  const { t } = useT();
  const b = overview.balance;
  if (!b) {
    return (
      <p className="text-sm text-muted-foreground">{t("absenceRequests.balance.unavailable")}</p>
    );
  }
  const cells: [string, number][] = [
    ["entitlement", b.entitlement + b.carriedIn],
    ["used", b.used],
    ["pending", b.pending],
    ["available", b.available],
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {cells.map(([k, v]) => (
        <div key={k} className="rounded-md bg-muted/40 p-3">
          <dt className="text-xs text-muted-foreground">{t(`absenceRequests.balance.${k}`)}</dt>
          <dd
            className={`text-xl font-semibold ${k === "available" && v < 0 ? "text-destructive" : ""}`}
          >
            {v}
          </dd>
        </div>
      ))}
    </dl>
  );
}
