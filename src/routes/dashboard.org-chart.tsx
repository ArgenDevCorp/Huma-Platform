import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AlertTriangle, Search } from "lucide-react";
import { humaHead } from "@/lib/page-head";
import { translate, useT } from "@/lib/i18n";
import { PageTitle } from "@/components/page-title";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { OrgChartCanvas } from "@/components/org-chart/org-chart-canvas";
import { NODE_HEIGHT, NODE_WIDTH } from "@/components/org-chart/org-chart-node";
import { canFollowLink } from "@/lib/module-links";
import { accessQueryOptions } from "@/lib/people/queries";
import { useModuleAccess } from "@/lib/people/hooks";
import { useOrgChart } from "@/lib/org-chart/hooks";
import { orgChartQueryOptions } from "@/lib/org-chart/queries";
import {
  buildForest,
  defaultCollapsed,
  expandTo,
  focusArea,
  layoutForest,
  searchPeople,
  type OrgForest,
} from "@/lib/org-chart/tree";
import type { OrgChartPerson } from "@/lib/org-chart/types";
import { ModuleSettingsButton } from "@/components/settings/module-settings-button";

const PATH = "/dashboard/org-chart";

export const Route = createFileRoute("/dashboard/org-chart")({
  head: () => humaHead(translate("orgChart.meta.title"), translate("orgChart.meta.description")),
  // Prefetched on the server and dehydrated after SSR; client navigations fetch from the hook.
  loader: async ({ context }) => {
    if (typeof window !== "undefined") return;
    const orgId = context.session.activeOrganizationId;
    if (!orgId) return;
    const { access } = await context.queryClient.ensureQueryData(accessQueryOptions(orgId));
    if (!canFollowLink(access, PATH)) return;
    await context.queryClient.prefetchQuery(orgChartQueryOptions(orgId));
  },
  component: OrgChartPage,
});

function OrgChartPage() {
  const { t } = useT();
  const access = useModuleAccess();
  if (!canFollowLink(access, PATH))
    return (
      <div className="space-y-6">
        <PageTitle>{t("orgChart.pageTitle")}</PageTitle>
        <Card className="p-8 text-center text-muted-foreground">
          {t("shell.noModuleAccess", { module: t("shell.nav.orgChart") })}
        </Card>
      </div>
    );
  return <OrgChartContent canOpen={canFollowLink(access, "/dashboard/people")} />;
}

function OrgChartContent({ canOpen }: { canOpen: boolean }) {
  const { t } = useT();
  const { data, isPending, isError } = useOrgChart();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <PageTitle>{t("orgChart.pageTitle")}</PageTitle>
          <p className="mt-1 text-sm text-muted-foreground">{t("orgChart.subtitle")}</p>
        </div>
        <ModuleSettingsButton group="structure" />
      </div>
      {isPending ? (
        <Card className="p-8 text-center text-muted-foreground">{t("orgChart.loading")}</Card>
      ) : isError || !data ? (
        <Card className="p-8 text-center text-muted-foreground">{t("orgChart.error")}</Card>
      ) : data.people.length === 0 ? (
        <Card className="p-8 text-center text-muted-foreground">{t("orgChart.empty")}</Card>
      ) : (
        <OrgChartView people={data.people} canOpen={canOpen} />
      )}
    </div>
  );
}

function OrgChartView({ people, canOpen }: { people: OrgChartPerson[]; canOpen: boolean }) {
  const { t } = useT();
  const navigate = useNavigate();
  const forest = useMemo(() => buildForest(people), [people]);
  const areas = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of people) if (p.departmentId) m.set(p.departmentId, p.departmentName);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [people]);

  const [area, setArea] = useState("all");
  const [collapsed, setCollapsed] = useState(() => defaultCollapsed(forest));
  const [forestSeen, setForestSeen] = useState<OrgForest>(forest);
  const [query, setQuery] = useState("");
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [centerNonce, setCenterNonce] = useState(0);
  const [fitNonce, setFitNonce] = useState(0);

  // New data (a refetch after a people write): reset the collapsed set to the default.
  if (forestSeen !== forest) {
    setForestSeen(forest);
    setCollapsed(defaultCollapsed(forest));
  }

  const focus = useMemo(() => (area === "all" ? null : focusArea(forest, area)), [forest, area]);
  const layout = useMemo(
    () =>
      layoutForest(forest, {
        nodeWidth: NODE_WIDTH,
        nodeHeight: NODE_HEIGHT,
        gapX: 24,
        gapY: 48,
        collapsed,
        visible: focus?.visible ?? null,
      }),
    [forest, collapsed, focus],
  );
  const results = useMemo(() => searchPeople(forest, query, 8), [forest, query]);

  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const selectPerson = (id: string) => {
    // Leaving an area focus (collapsed = none) must not expand the whole org: start from default.
    const leaveArea = focus !== null && !focus.visible.has(id);
    if (leaveArea) setArea("all");
    setCollapsed((prev) => expandTo(forest, leaveArea ? defaultCollapsed(forest) : prev, id));
    setHighlightId(id);
    setQuery("");
    setCenterNonce((n) => n + 1);
  };

  const changeArea = (value: string) => {
    setArea(value);
    setCollapsed(value === "all" ? defaultCollapsed(forest) : new Set());
    setFitNonce((n) => n + 1);
  };

  const open = (id: string) => {
    if (!canOpen) return;
    void navigate({ to: "/dashboard/people/$employeeId", params: { employeeId: id } });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results[0]) selectPerson(results[0].id);
              if (e.key === "Escape") setQuery("");
            }}
            placeholder={t("orgChart.search.placeholder")}
            aria-label={t("orgChart.search.label")}
            className="pl-9"
          />
          {query.trim() !== "" && (
            <ul
              role="listbox"
              aria-label={t("orgChart.search.label")}
              className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border border-border bg-popover p-1 shadow-md"
            >
              {results.length === 0 ? (
                <li className="px-3 py-2 text-sm text-muted-foreground">
                  {t("orgChart.search.noResults")}
                </li>
              ) : (
                results.map((p) => (
                  <li key={p.id} role="option" aria-selected={false}>
                    <button
                      type="button"
                      onClick={() => selectPerson(p.id)}
                      className="w-full rounded px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                    >
                      <span className="block font-medium">{p.fullName}</span>
                      <span className="block text-xs text-muted-foreground">
                        {[p.position, p.departmentName].filter(Boolean).join(" · ")}
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}
        </div>
        <div className="w-full max-w-xs">
          <Select value={area} onValueChange={changeArea}>
            <SelectTrigger aria-label={t("orgChart.area.label")}>
              <SelectValue placeholder={t("orgChart.area.label")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("orgChart.area.all")}</SelectItem>
              {areas.map(([id, name]) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setCollapsed(new Set())}>
            {t("orgChart.controls.expandAll")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setCollapsed(defaultCollapsed(forest));
              setFitNonce((n) => n + 1);
            }}
          >
            {t("orgChart.controls.collapseAll")}
          </Button>
        </div>
      </div>

      {(forest.orphans.length > 0 || forest.cycles.length > 0) && (
        <div className="flex items-start gap-2 rounded-md border border-border bg-card p-3 text-sm text-muted-foreground">
          <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-1">
            {forest.orphans.length > 0 && (
              <p>{t("orgChart.warnings.orphans", { count: forest.orphans.length })}</p>
            )}
            {forest.cycles.length > 0 && <p>{t("orgChart.warnings.cycles")}</p>}
          </div>
        </div>
      )}

      <OrgChartCanvas
        layout={layout}
        dimmed={focus?.dimmed ?? new Set()}
        highlightId={highlightId}
        centerNonce={centerNonce}
        fitNonce={fitNonce}
        canOpen={canOpen}
        onOpen={open}
        onToggle={toggle}
      />
    </div>
  );
}
