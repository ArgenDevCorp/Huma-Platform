import { createFileRoute, Link, useRouteContext } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  Cake,
  Flag,
  Globe2,
  Languages,
  Mail,
  MapPin,
  MessageCircle,
  Search,
  UserRound,
} from "lucide-react";
import { z } from "zod";
import { OrgChartCanvas } from "@/components/org-chart/org-chart-canvas";
import { NODE_HEIGHT, NODE_WIDTH } from "@/components/org-chart/org-chart-node";
import { PersonAvatar } from "@/components/portal/person-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePortalDirectory } from "@/lib/directory/hooks";
import {
  birthdayLabel,
  canShowOrgChart,
  directoryDepartments,
  directoryOrgChart,
  portalChartCollapsed,
  filterDirectory,
  fullName,
  whatsappHref,
} from "@/lib/directory/logic";
import type { DirectoryPerson } from "@/lib/directory/types";
import { translate, useT } from "@/lib/i18n";
import { peopleErrorCode } from "@/lib/people/types";
import { buildForest, layoutForest } from "@/lib/org-chart/tree";
import { humaHead } from "@/lib/page-head";
import { cn } from "@/lib/utils";

/** People rendered per step (the directory can have hundreds). */
const PAGE = 40;

const search = z.object({ view: z.enum(["list", "chart"]).optional() });

export const Route = createFileRoute("/portal/directory")({
  head: () =>
    humaHead(translate("directory.meta.directory"), translate("directory.meta.directory")),
  validateSearch: (s) => search.parse(s),
  component: PortalDirectoryPage,
});

function PortalDirectoryPage() {
  const { t } = useT();
  const { portalOrgId, session } = useRouteContext({ from: "/portal" });
  const orgId = portalOrgId ?? "";
  const viewerId =
    session.employeeAccounts.find((a) => a.organizationId === portalOrgId)?.employeeId ?? null;
  const { view = "list" } = Route.useSearch();
  const directory = usePortalDirectory(orgId);
  const [query, setQuery] = useState("");
  const [area, setArea] = useState("all");
  const [limit, setLimit] = useState(PAGE);

  const people = useMemo(() => directory.data?.people ?? [], [directory.data]);
  const areas = useMemo(() => directoryDepartments(people), [people]);
  const shown = useMemo(
    () => filterDirectory(people, query, area === "all" ? null : area),
    [people, query, area],
  );

  if (directory.isPending)
    return <p className="text-sm text-muted-foreground">{t("portal.loading")}</p>;
  if (directory.isError && peopleErrorCode(directory.error) === "forbidden") {
    return (
      <div className="rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-6 text-center">
        <p className="text-sm text-muted-foreground">{t("directory.errors.notYet")}</p>
      </div>
    );
  }
  if (directory.isError || !directory.data) {
    return (
      <div className="rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-6 text-center">
        <p className="text-sm">{t("directory.errors.load")}</p>
        <button
          type="button"
          className="mt-3 text-sm font-semibold text-primary hover:underline"
          onClick={() => void directory.refetch()}
        >
          {t("directory.errors.retry")}
        </button>
      </div>
    );
  }
  const chartOn = canShowOrgChart(directory.data.fields);
  const tab =
    "rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground";
  const tabActive = "bg-muted font-semibold text-foreground";

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t("directory.directory.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("directory.directory.subtitle")}</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav className="flex gap-1" aria-label={t("directory.directory.title")}>
          <Link
            to="/portal/directory"
            search={{}}
            className={cn(tab, view === "list" && tabActive)}
            aria-current={view === "list" ? "page" : undefined}
          >
            {t("directory.directory.list")}
          </Link>
          <Link
            to="/portal/directory"
            search={{ view: "chart" }}
            className={cn(tab, view === "chart" && tabActive)}
            aria-current={view === "chart" ? "page" : undefined}
          >
            {t("directory.directory.orgChart")}
          </Link>
        </nav>
        <Link to="/portal/profile" className="text-sm font-semibold text-primary hover:underline">
          {t("directory.directory.editMine")}
        </Link>
      </div>

      {view === "chart" ? (
        chartOn ? (
          <PortalOrgChart people={people} viewerId={viewerId} />
        ) : (
          <p className="rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-4 text-sm text-muted-foreground">
            {t("directory.directory.orgChartOff")}
          </p>
        )
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(PAGE);
                }}
                placeholder={t("directory.directory.search")}
                aria-label={t("directory.directory.search")}
                className="pl-9"
              />
            </div>
            {areas.length > 1 && (
              <div className="sm:w-56">
                <Select
                  value={area}
                  onValueChange={(v) => {
                    setArea(v);
                    setLimit(PAGE);
                  }}
                >
                  <SelectTrigger aria-label={t("directory.directory.area")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("directory.directory.allAreas")}</SelectItem>
                    {areas.map((a) => (
                      <SelectItem key={a} value={a}>
                        {a}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {t("directory.directory.count", { count: shown.length })}
          </p>
          {shown.length === 0 ? (
            <p className="rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-4 text-sm text-muted-foreground">
              {t("directory.directory.empty")}
            </p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {shown.slice(0, limit).map((p) => (
                <PersonCard key={p.id} person={p} />
              ))}
            </ul>
          )}
          {shown.length > limit && (
            <Button
              variant="outline"
              className="mx-auto flex w-full sm:w-72"
              onClick={() => setLimit((l) => l + PAGE)}
            >
              {t("directory.directory.more", { count: shown.length - limit })}
            </Button>
          )}
          <p className="text-xs text-muted-foreground">{t("directory.directory.privacy")}</p>
        </>
      )}
    </section>
  );
}

function PersonCard({ person: p }: { person: DirectoryPerson }) {
  const { t, lang } = useT();
  const wa = whatsappHref(p.whatsapp);
  const place = [p.region, p.country].filter(Boolean).join(", ");
  const details = [p.position, p.department].filter(Boolean).join(" · ");
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-5 text-sm shadow-[0_1px_2px_rgb(58_23_71/0.06)]">
      <div className="flex min-w-0 items-center gap-3">
        <PersonAvatar firstName={p.firstName} lastName={p.lastName} size="md" />
        <div className="min-w-0">
          <p className="font-semibold [overflow-wrap:anywhere]">{fullName(p)}</p>
          {details && <p className="text-muted-foreground [overflow-wrap:anywhere]">{details}</p>}
        </div>
      </div>
      <ul className="space-y-1 text-xs text-muted-foreground">
        {p.managerName && (
          <li className="flex items-center gap-1.5 text-foreground/80">
            <UserRound aria-hidden className="h-3.5 w-3.5 shrink-0" />
            {t("directory.directory.leader", { name: p.managerName })}
          </li>
        )}
        {(p.office || p.modality) && (
          <li className="flex items-center gap-1.5">
            <MapPin aria-hidden className="h-3.5 w-3.5 shrink-0" />
            {[p.modality ? t(`directory.modality.${p.modality}`) : null, p.office]
              .filter(Boolean)
              .join(" · ")}
          </li>
        )}
        {place && (
          <li className="flex items-center gap-1.5">
            <Globe2 aria-hidden className="h-3.5 w-3.5 shrink-0" />
            {t("directory.directory.place", { value: place })}
          </li>
        )}
        {p.nationality && (
          <li className="flex items-center gap-1.5">
            <Flag aria-hidden className="h-3.5 w-3.5 shrink-0" />
            {t("directory.directory.nationality", { value: p.nationality })}
          </li>
        )}
        {p.languages && (
          <li className="flex items-center gap-1.5">
            <Languages aria-hidden className="h-3.5 w-3.5 shrink-0" />
            {p.languages
              .map((code) => {
                const key = `employeeEdit.language.${code}`;
                const label = t(key);
                return label === key ? code : label;
              })
              .join(", ")}
          </li>
        )}
        {p.birthday && (
          <li className="flex items-center gap-1.5">
            <Cake aria-hidden className="h-3.5 w-3.5 shrink-0" />
            {t("directory.directory.birthday", { date: birthdayLabel(p.birthday, lang) })}
          </li>
        )}
      </ul>
      {(p.workEmail || wa) && (
        <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3">
          {p.workEmail && (
            <a
              href={`mailto:${p.workEmail}`}
              className="inline-flex min-w-0 items-center gap-1.5 font-medium text-primary hover:underline"
              aria-label={`${t("directory.directory.email")}: ${fullName(p)}`}
            >
              <Mail aria-hidden className="h-4 w-4 shrink-0" />
              <span className="truncate">{p.workEmail}</span>
            </a>
          )}
          {wa && (
            <a
              href={wa}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
              aria-label={`${t("directory.directory.whatsapp")}: ${fullName(p)}`}
            >
              <MessageCircle aria-hidden className="h-4 w-4 shrink-0" />
              {p.whatsapp}
            </a>
          )}
        </div>
      )}
    </li>
  );
}

/** Read-only org chart of the listed people (leaders as the directory shows them). */
function PortalOrgChart({
  people,
  viewerId,
}: {
  people: readonly DirectoryPerson[];
  viewerId: string | null;
}) {
  const forest = useMemo(() => buildForest(directoryOrgChart(people)), [people]);
  const [collapsed, setCollapsed] = useState(() => portalChartCollapsed(forest, viewerId));
  const start = viewerId && forest.byId.has(viewerId) ? viewerId : null;
  const layout = useMemo(
    () =>
      layoutForest(forest, {
        nodeWidth: NODE_WIDTH,
        nodeHeight: NODE_HEIGHT,
        gapX: 24,
        gapY: 48,
        collapsed,
      }),
    [forest, collapsed],
  );
  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <OrgChartCanvas
      layout={layout}
      dimmed={new Set()}
      highlightId={start}
      centerNonce={start ? 1 : 0}
      fitNonce={0}
      canOpen={false}
      onOpen={() => {}}
      onToggle={toggle}
    />
  );
}
