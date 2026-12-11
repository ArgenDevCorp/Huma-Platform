/** Person timeline (B19): filters, year, "as of" card, list grouped by year and month. */
import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateInput } from "@/components/date-input";
import { dateBoundsError } from "@/lib/date-bounds";
import { Label } from "@/components/ui/label";
import { percentChange } from "@/lib/compensation/money";
import { useT } from "@/lib/i18n";
import { useEmployeeTimeline } from "@/lib/timeline/hooks";
import type { TimelineItem } from "@/lib/timeline/types";
import { JobEntryDialog, VoidJobEntryDialog } from "./job-entry-dialog";
import { SnapshotCard } from "./snapshot-card";
import { TimelineEntry } from "./timeline-item";
import { availableGroups, groupOf, TimelineFilters, type TimelineGroup } from "./timeline-filters";

function previousDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** % against the previous (older) salary with the same currency and period. */
function salaryPercents(items: TimelineItem[]): Map<string, number | null> {
  const out = new Map<string, number | null>();
  const comp = items.filter((i) => i.data.kind === "compensation_changed");
  for (let i = 0; i < comp.length; i++) {
    const cur = comp[i].data;
    if (cur.kind !== "compensation_changed") continue;
    const prev = comp
      .slice(i + 1)
      .find(
        (p) =>
          p.data.kind === "compensation_changed" &&
          p.data.currency === cur.currency &&
          p.data.period === cur.period,
      );
    out.set(
      comp[i].id,
      prev && prev.data.kind === "compensation_changed" ? percentChange(prev.data, cur) : null,
    );
  }
  return out;
}

export function PersonTimeline({
  employeeId,
  hireDate,
  exitDate,
}: {
  employeeId: string;
  hireDate: string;
  exitDate: string | null;
}) {
  const { t, lang } = useT();
  const q = useEmployeeTimeline(employeeId);
  const [hidden, setHidden] = useState<Set<TimelineGroup>>(new Set());
  const [year, setYear] = useState<string>("all");
  const [asOf, setAsOf] = useState<string>("");
  const [snapshotOn, setSnapshotOn] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [voiding, setVoiding] = useState<string | null>(null);

  const data = q.data;
  const groups = useMemo(() => (data ? availableGroups(data.sources) : []), [data]);
  const active = useMemo(() => new Set(groups.filter((g) => !hidden.has(g))), [groups, hidden]);
  const percents = useMemo(() => salaryPercents(data?.items ?? []), [data]);
  const years = useMemo(
    () => [...new Set((data?.items ?? []).map((i) => i.on.slice(0, 4)))].sort().reverse(),
    [data],
  );
  const visible = (data?.items ?? []).filter(
    (i) => active.has(groupOf(i.kind)) && (year === "all" || i.on.startsWith(year)),
  );
  const byMonth = useMemo(() => {
    const m = new Map<string, TimelineItem[]>();
    for (const i of visible) {
      const key = i.on.slice(0, 7);
      m.set(key, [...(m.get(key) ?? []), i]);
    }
    return [...m.entries()];
  }, [visible]);

  if (q.isLoading) return <p className="text-sm text-muted-foreground">{t("timeline.loading")}</p>;
  if (q.isError || !data)
    return (
      <Card role="alert" className="space-y-2 p-4 text-sm">
        <p className="text-destructive">{t("timeline.error")}</p>
        <Button variant="outline" size="sm" onClick={() => q.refetch()}>
          {t("timeline.retry")}
        </Button>
      </Card>
    );

  const today = data.today;
  const yesterday = previousDay(today);
  const maxPast = exitDate && exitDate < yesterday ? exitDate : yesterday;
  const monthLabel = (key: string) =>
    new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${key}-01T00:00:00Z`));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="timeline-year">{t("timeline.year")}</Label>
          <select
            id="timeline-year"
            className="flex h-9 rounded-md border border-input bg-background px-3 text-sm"
            value={year}
            onChange={(e) => setYear(e.target.value)}
          >
            <option value="all">{t("timeline.allYears")}</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="timeline-asof">{t("timeline.viewAsOf")}</Label>
          <div className="flex items-start gap-2">
            <DateInput
              id="timeline-asof"
              max={today}
              value={asOf}
              onChange={setAsOf}
              required={false}
              className="w-40"
              wrapperClassName="max-w-[14rem]"
            />
            <Button
              variant="outline"
              size="sm"
              className="h-9"
              disabled={!asOf || dateBoundsError(asOf, { max: today }) !== null}
              onClick={() => setSnapshotOn(asOf)}
            >
              {t("timeline.viewAsOf")}
            </Button>
          </div>
        </div>
        {data.canEditJob && maxPast >= hireDate && (
          <Button size="sm" variant="outline" className="h-9" onClick={() => setAdding(true)}>
            <Plus className="mr-1 h-4 w-4" />
            {t("jobHistory.add")}
          </Button>
        )}
      </div>
      <TimelineFilters
        groups={groups}
        active={active}
        onToggle={(g) =>
          setHidden((s) => {
            const next = new Set(s);
            if (next.has(g)) next.delete(g);
            else next.add(g);
            return next;
          })
        }
      />
      {snapshotOn && (
        <SnapshotCard employeeId={employeeId} on={snapshotOn} onClose={() => setSnapshotOn(null)} />
      )}
      {data.unavailable.includes("compensation") && (
        <p className="text-xs text-muted-foreground">{t("timeline.compensationUnavailable")}</p>
      )}
      {data.truncated.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {t("timeline.truncated", {
            sources: data.truncated.map((s) => t(`timeline.sources.${s}`)).join(", "),
          })}
        </p>
      )}
      {visible.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted-foreground">{t("timeline.empty")}</Card>
      ) : (
        <div className="space-y-6">
          {byMonth.map(([key, items]) => (
            <section key={key} aria-label={monthLabel(key)}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {monthLabel(key)}
              </h3>
              <ol className="border-l pl-3">
                {items.map((item) => (
                  <TimelineEntry
                    key={item.id}
                    item={item}
                    percent={percents.get(item.id)}
                    onVoid={data.canEditJob ? setVoiding : undefined}
                  />
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
      {data.canEditJob && (
        <JobEntryDialog
          employeeId={employeeId}
          hireDate={hireDate}
          maxDate={maxPast}
          open={adding}
          onOpenChange={setAdding}
        />
      )}
      <VoidJobEntryDialog entryId={voiding} onClose={() => setVoiding(null)} />
    </div>
  );
}
