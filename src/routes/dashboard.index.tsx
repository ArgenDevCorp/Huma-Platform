import { createFileRoute, Link } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Cake,
  PartyPopper,
  Building2,
  UserPlus,
  LogOut,
  ChevronRight,
  CalendarOff,
  AlertTriangle,
  RefreshCw,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useModuleAccess, useOrgToday } from "@/lib/people/hooks";
import { accessQueryOptions } from "@/lib/people/queries";
import { canFollowLink } from "@/lib/module-links";
import { useHomeNews } from "@/lib/calendar/hooks";
import { homeNewsView } from "@/lib/home-news";
import { homeNewsQueryOptions } from "@/lib/calendar/queries";
import { absentPanelQueryOptions } from "@/lib/absences/queries";
import { AbsentPanel, canSeeAbsentPanel } from "@/components/absences/absent-panel";
import { DEFAULT_TIMEZONE, orgToday } from "@/lib/org-today";
import { greetingName, readCurrentUser } from "@/lib/current-user";
import {
  UPCOMING_WEEKS,
  dayLabel,
  weekLabel,
  type NewsCategory,
  type NewsItem,
} from "@/lib/weekly-news";
import { HandCircle, HandUnderline } from "@/components/brand";
import { cn } from "@/lib/utils";
import { translate, useT } from "@/lib/i18n";

export const Route = createFileRoute("/dashboard/")({
  head: () => humaHead(translate("home.meta.title"), translate("home.meta.description")),
  // Weekly news computed on the server (organization timezone and module access), dehydrated
  // after SSR. Client navigations fetch it from the component (the language is client-side).
  loader: async ({ context }) => {
    if (typeof window !== "undefined") return;
    const orgId = context.session.activeOrganizationId;
    if (!orgId) return;
    const { access } = await context.queryClient.ensureQueryData(accessQueryOptions(orgId));
    if (access.home === "none") return;
    const membership = context.session.memberships.find((m) => m.organizationId === orgId);
    const today = orgToday(membership?.organizationTimezone || DEFAULT_TIMEZONE);
    await Promise.all([
      context.queryClient.prefetchQuery(homeNewsQueryOptions(orgId, "es", today)),
      // B13: "Ausentes" panel (home:view plus absences or calendar view), today and all areas.
      canSeeAbsentPanel(access)
        ? context.queryClient.prefetchQuery(absentPanelQueryOptions(orgId, "today", null, today))
        : Promise.resolve(),
    ]);
  },
  component: Home,
});

// Left: what needs handling (hires and exits). Right: celebrations and events.
const CATEGORIES: {
  id: NewsCategory;
  titleKey: string;
  hintKey: string;
  emptyKey: string;
  icon: LucideIcon;
  tint: string;
  tile: string;
  mark: "circle" | "underline";
  column: 0 | 1;
  all: { labelKey: string; to: string };
}[] = [
  {
    id: "hires",
    titleKey: "home.categories.hires.title",
    hintKey: "home.categories.hires.hint",
    emptyKey: "home.categories.hires.empty",
    icon: UserPlus,
    tint: "bg-lima text-ciruela",
    tile: "bg-lima text-ciruela",
    mark: "circle",
    column: 0,
    all: { labelKey: "home.categories.hires.all", to: "/dashboard/onboarding" },
  },
  {
    id: "exits",
    titleKey: "home.categories.exits.title",
    hintKey: "home.categories.exits.hint",
    emptyKey: "home.categories.exits.empty",
    icon: LogOut,
    tint: "bg-rosa text-ciruela",
    tile: "bg-rosa text-ciruela",
    mark: "circle",
    column: 0,
    all: { labelKey: "home.categories.exits.all", to: "/dashboard/offboarding" },
  },
  {
    id: "birthdays",
    titleKey: "home.categories.birthdays.title",
    hintKey: "home.categories.birthdays.hint",
    emptyKey: "home.categories.birthdays.empty",
    icon: Cake,
    tint: "bg-celeste text-ciruela",
    tile: "bg-celeste text-ciruela",
    mark: "underline",
    column: 1,
    all: { labelKey: "home.categories.birthdays.all", to: "/dashboard/calendar" },
  },
  {
    id: "anniversaries",
    titleKey: "home.categories.anniversaries.title",
    hintKey: "home.categories.anniversaries.hint",
    emptyKey: "home.categories.anniversaries.empty",
    icon: PartyPopper,
    tint: "bg-rosa text-ciruela",
    tile: "border border-border bg-card text-ciruela dark:text-crema",
    mark: "underline",
    column: 1,
    all: { labelKey: "home.categories.anniversaries.all", to: "/dashboard/calendar" },
  },
  {
    id: "events",
    titleKey: "home.categories.events.title",
    hintKey: "home.categories.events.hint",
    emptyKey: "home.categories.events.empty",
    icon: Building2,
    tint: "bg-ciruela text-lima",
    tile: "bg-ciruela text-lima",
    mark: "circle",
    column: 1,
    all: { labelKey: "home.categories.events.all", to: "/dashboard/calendar" },
  },
  {
    id: "holidays",
    titleKey: "home.categories.holidays.title",
    hintKey: "home.categories.holidays.hint",
    emptyKey: "home.categories.holidays.empty",
    icon: CalendarOff,
    tint: "bg-celeste text-ciruela",
    tile: "bg-celeste text-ciruela",
    mark: "underline",
    column: 1,
    all: { labelKey: "home.categories.holidays.all", to: "/dashboard/calendar" },
  },
];
/** Visible rows per block before "Ver más". */
const MAX_ROWS = 8;
const KIND_ICON: Record<string, LucideIcon> = { birthday: Cake, anniversary: PartyPopper };

function NewsRow({ item, today }: { item: NewsItem; today: string }) {
  const cat = CATEGORIES.find((c) => c.id === item.category)!;
  const Icon = KIND_ICON[item.kind] ?? cat.icon;
  const past = item.date < today;
  const { lang } = useT();
  const when = dayLabel(item.date, today, lang);
  const linked = canFollowLink(useModuleAccess(), item.link.to);
  const className = cn(
    "group flex items-center gap-3 rounded-md border border-border bg-card p-3 transition-all hover:-translate-y-0.5 hover:border-ciruela/30 hover:shadow-sm",
    past && "opacity-70",
  );
  const content = (
    <>
      <span className={cn("grid h-10 w-10 shrink-0 place-items-center", cat.tint)}>
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{item.title}</span>
        <span className="block truncate text-xs text-muted-foreground">{item.detail}</span>
      </span>
      <span
        className={cn(
          "shrink-0 rounded-sm px-2.5 py-0.5 text-[11px] font-semibold",
          item.date === today ? "bg-lima text-ciruela" : "bg-muted text-muted-foreground",
        )}
      >
        {when}
      </span>
      {linked && (
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
      )}
    </>
  );
  return (
    <li>
      {linked ? (
        <Link to={item.link.to} search={item.link.search as never} className={className}>
          {content}
        </Link>
      ) : (
        <div className={className}>{content}</div>
      )}
    </li>
  );
}

function Home() {
  // Decision 3 (B9): Inicio is always in the menu; without `home` access it is only the greeting.
  const access = useModuleAccess();
  return access.home === "none" ? <GreetingOnly /> : <HomeNews />;
}

function GreetingOnly() {
  const { t } = useT();
  const [name, setName] = useState("");
  useEffect(() => {
    setName(greetingName(readCurrentUser()));
  }, []);
  return (
    <h1 className="text-5xl sm:text-6xl">
      {t("home.greeting")}{" "}
      <span className="relative inline-block">
        {name || " "}
        <HandUnderline className="absolute -bottom-3 left-0 h-4 w-full text-rosa" />
      </span>
    </h1>
  );
}

function HomeNews() {
  // Computed on the server: same people data as Payroll, Onboarding and Calendar, plus the
  // company events, filtered by the modules the member can view.
  const { t, lang } = useT();
  const access = useModuleAccess();
  const orgDay = useOrgToday();
  const { data, isError, refetch, isFetching } = useHomeNews();
  const today = data?.today ?? orgDay;
  // PL-13: a failed first load is an error with a retry, never "nothing this week".
  const view = homeNewsView(data, isError);
  const news: NewsItem[] | null = view.items;
  // The greeting name lives in the browser: it is read on mount.
  const [name, setName] = useState("");
  useEffect(() => {
    setName(greetingName(readCurrentUser()));
  }, []);

  const [expanded, setExpanded] = useState<Set<NewsCategory>>(new Set());
  const byCat = (id: NewsCategory) => (news ?? []).filter((n) => n.category === id);
  const total = news?.length ?? 0;
  const todayCount = (news ?? []).filter((n) => n.date === today).length;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-5xl sm:text-6xl">
          {t("home.greeting")}{" "}
          <span className="relative inline-block">
            {name || " "}
            <HandUnderline className="absolute -bottom-3 left-0 h-4 w-full text-rosa" />
          </span>
        </h1>
        <p className="mt-6 text-lg">{t("home.intro")}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {weekLabel(today, lang)}
          {news &&
            ` · ${t("home.newsCount", { count: total })}${todayCount ? ` · ${t("home.todayCount", { count: todayCount })}` : ""}`}
        </p>
      </div>

      {/* Summary in numbers, in colored blocks with the number marked by hand (manual, p. 36). */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {CATEGORIES.map((c) => {
          const n = byCat(c.id).length;
          return (
            <a
              key={c.id}
              href={`#${c.id}`}
              onClick={(e) => {
                e.preventDefault();
                document
                  .getElementById(c.id)
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className={cn(
                "group flex flex-col justify-between gap-3 p-4 transition-transform hover:-translate-y-0.5",
                c.tile,
              )}
            >
              <span className="text-sm font-medium">{t(c.titleKey)}</span>
              <span className="relative ml-2 inline-block self-start px-1.5">
                <b className="font-display text-4xl font-extrabold tabular-nums">
                  {news ? n : "–"}
                </b>
                {c.mark === "circle" ? (
                  <HandCircle
                    className={cn(
                      "absolute -inset-x-3 -inset-y-1 h-[calc(100%+0.5rem)] w-[calc(100%+1.5rem)]",
                      c.id === "hires" || c.id === "events" ? "text-rosa" : "text-celeste",
                    )}
                    width={2}
                  />
                ) : (
                  <HandUnderline
                    className={cn(
                      "absolute -bottom-1 left-0 h-2.5 w-[140%]",
                      c.id === "birthdays" ? "text-white" : "text-rosa",
                    )}
                    width={2}
                  />
                )}
              </span>
            </a>
          );
        })}
      </div>

      {canSeeAbsentPanel(access) && <AbsentPanel />}

      {view.state === "error" ? (
        <Card role="alert" className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="flex min-w-0 items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden />
            <div className="min-w-0">
              <p className="font-semibold">{t("home.loadErrorTitle")}</p>
              <p className="text-sm text-muted-foreground">{t("home.loadErrorBody")}</p>
            </div>
          </div>
          <Button variant="outline" disabled={isFetching} onClick={() => void refetch()}>
            <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} />
            {t("home.retry")}
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          {[CATEGORIES.filter((c) => c.column === 0), CATEGORIES.filter((c) => c.column === 1)].map(
            (column, ci) => (
              <div key={ci} className="min-w-0 space-y-4">
                {column.map((c) => {
                  const items = byCat(c.id);
                  const open = expanded.has(c.id);
                  const visible = open ? items : items.slice(0, MAX_ROWS);
                  return (
                    <Card key={c.id} id={c.id} className="scroll-mt-24 p-5">
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={cn("grid h-10 w-10 shrink-0 place-items-center", c.tint)}
                          >
                            <c.icon className="h-5 w-5" />
                          </span>
                          <div>
                            <h2 className="text-lg">{t(c.titleKey)}</h2>
                            <p className="text-xs text-muted-foreground">
                              {items.length} {t(c.hintKey, { weeks: UPCOMING_WEEKS + 1 })}
                            </p>
                          </div>
                        </div>
                        {canFollowLink(access, c.all.to) && (
                          <Link
                            to={c.all.to as never}
                            className="text-xs font-semibold text-primary hover:underline"
                          >
                            {t(c.all.labelKey)} →
                          </Link>
                        )}
                      </div>
                      {news === null ? (
                        <div className="h-16 animate-pulse rounded-2xl bg-muted/60" />
                      ) : items.length ? (
                        <>
                          <ul className="space-y-2">
                            {visible.map((it) => (
                              <NewsRow key={it.id} item={it} today={today} />
                            ))}
                          </ul>
                          {items.length > MAX_ROWS && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpanded((s) => {
                                  const n = new Set(s);
                                  if (n.has(c.id)) n.delete(c.id);
                                  else n.add(c.id);
                                  return n;
                                })
                              }
                              className="mt-3 w-full rounded-md border border-border py-2 text-xs font-semibold text-muted-foreground transition-colors hover:border-ciruela/40 hover:text-foreground"
                            >
                              {open
                                ? t("home.showLess")
                                : t("home.showMore", { count: items.length - MAX_ROWS })}
                            </button>
                          )}
                        </>
                      ) : (
                        <p className="rounded-2xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                          {t(c.emptyKey)}
                        </p>
                      )}
                    </Card>
                  );
                })}
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}
