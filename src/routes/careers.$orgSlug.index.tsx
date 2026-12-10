import { useCallback, useState, useSyncExternalStore } from "react";
import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  CareersNotFound,
  CareersShell,
  CompanyAbout,
  hasCompanyAbout,
  PostingChips,
} from "@/components/recruiting/careers/careers-layout";
import { PortalFilterBar } from "@/components/recruiting/careers/portal-filters";
import { getCareersPortal, type CareerPosting } from "@/lib/recruiting-careers.functions";
import { translate, useT } from "@/lib/i18n";
import { factsLine } from "@/lib/recruiting/posting-facts";
import { closingDay } from "@/lib/recruiting/posting-dates";
import { accentStyle } from "@/lib/recruiting/portal-branding";
import {
  filterPostings,
  portalSearch,
  portalSearchParams,
  searchFilters,
  type PortalFilters,
} from "@/lib/recruiting/portal-filters";
import {
  CAREERS_FALLBACK_IMAGE,
  careersHead,
  careersUrl,
  closesSoon,
  daysSincePosted,
  isNewPosting,
  relativeDays,
  type CareersSource,
} from "@/lib/recruiting/careers-seo";

export const Route = createFileRoute("/careers/$orgSlug/")({
  // ?q=&area=&loc=&mode= (P1.2) and ?source= (P0.7); anything else is dropped.
  validateSearch: portalSearch,
  loader: async ({ params }) => {
    const page = await getCareersPortal({ data: { orgSlug: params.orgSlug } });
    // 404 only for an unknown or disabled company; an enabled portal without postings is a
    // normal page (200) with the empty state.
    if (!page?.company) throw notFound();
    return {
      jobs: page.jobs,
      company: page.company,
      logoUrl: page.logoUrl,
      branding: page.branding,
      now: page.now,
      // Canonical and og:url never carry the query (filters or origin).
      url: careersUrl(page.origin, `/careers/${params.orgSlug}`),
      image: page.logoUrl ?? careersUrl(page.origin, CAREERS_FALLBACK_IMAGE),
    };
  },
  // Filtering is client-side over the server render: changing ?q= must not read again (each read
  // counts against the public limit).
  staleTime: 5 * 60_000,
  head: ({ loaderData }) =>
    loaderData
      ? careersHead({
          title: translate("atsUi.careers.workAt", { company: loaderData.company }),
          description:
            loaderData.branding.welcome ??
            translate("atsUi.careers.portalDescription", { company: loaderData.company }),
          url: loaderData.url,
          image: loaderData.image,
        })
      : { meta: [{ title: translate("ats.careers.portal") }] },
  component: CareerPostings,
  notFoundComponent: () => <CareersNotFound />,
});

function CareerPostings() {
  const { jobs, company, logoUrl, branding, now } = Route.useLoaderData();
  const { orgSlug } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { t, lang } = useT();
  const [tab, setTab] = useState<"jobs" | "about">("jobs");
  // From lg the tabs are hidden and both columns show: no tab roles there.
  const tabs = !useWideLayout();
  const source = search.source;
  const filtered = filterPostings(jobs, searchFilters(search), lang);
  const onFilters = useCallback(
    (next: PortalFilters) =>
      void navigate({
        search: portalSearchParams({ ...next, source }),
        replace: true,
        resetScroll: false,
      }),
    [navigate, source],
  );
  const about = hasCompanyAbout(branding);
  const accent = branding.accent
    ? { className: "careers-accent", style: accentStyle(branding.accent) }
    : undefined;

  const intro = (
    <>
      <h1 className="text-3xl font-semibold wrap-anywhere sm:text-4xl">
        {t("atsUi.careers.workAt", { company })}
      </h1>
      {branding.welcome && (
        <p className="mt-3 max-w-2xl text-lg leading-relaxed wrap-anywhere">{branding.welcome}</p>
      )}
      <p className="mt-2 text-muted-foreground">
        {t("atsUi.careers.openCount", { count: jobs.length })}
      </p>
    </>
  );

  const list = !jobs.length ? (
    <div className="space-y-3 rounded-2xl border bg-card px-6 py-12 text-center">
      <h2 className="text-xl font-semibold">{t("atsUi.careers.emptyTitle")}</h2>
      <p className="text-muted-foreground">{t("atsUi.careers.emptyBody")}</p>
    </div>
  ) : (
    <div className="space-y-4">
      <PortalFilterBar
        filters={filtered.filters}
        facets={filtered.facets}
        results={filtered.jobs.length}
        active={filtered.active}
        onChange={onFilters}
        accent={accent}
      />
      {filtered.jobs.length ? (
        <ul className="grid gap-3">
          {filtered.jobs.map((job) => (
            <li key={job.job_slug}>
              <PostingCard job={job} orgSlug={orgSlug} source={source} now={now} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="space-y-3 rounded-2xl border bg-card px-6 py-12 text-center">
          <h2 className="text-xl font-semibold">{t("careersPortal.filters.noResultsTitle")}</h2>
          <p className="text-muted-foreground">{t("careersPortal.filters.noResultsBody")}</p>
          <Button type="button" variant="outline" onClick={() => onFilters({})}>
            {t("careersPortal.filters.clear")}
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <CareersShell
      company={company}
      logoUrl={logoUrl}
      branding={branding}
      cover={branding.coverUrl}
      wide={about}
      help
    >
      {intro}
      {about ? (
        <>
          <div
            role="tablist"
            aria-label={t("careersPortal.tabs.label")}
            className="mt-6 flex border-b lg:hidden"
          >
            {(["jobs", "about"] as const).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                id={`portal-tab-${key}`}
                aria-selected={tab === key}
                aria-controls={`portal-panel-${key}`}
                tabIndex={tab === key ? 0 : -1}
                className={`-mb-px min-h-11 border-b-2 px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  tab === key
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
                onClick={() => setTab(key)}
                onKeyDown={(event) => {
                  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
                  const next = key === "jobs" ? "about" : "jobs";
                  setTab(next);
                  document.getElementById(`portal-tab-${next}`)?.focus();
                }}
              >
                {t(`careersPortal.tabs.${key}`)}
              </button>
            ))}
          </div>
          <div className="mt-6 lg:mt-8 lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start lg:gap-12">
            <div
              id="portal-panel-jobs"
              role={tabs ? "tabpanel" : undefined}
              aria-labelledby={tabs ? "portal-tab-jobs" : undefined}
              className={`min-w-0 ${tab === "jobs" ? "" : "hidden lg:block"}`}
            >
              {list}
            </div>
            <aside
              id="portal-panel-about"
              role={tabs ? "tabpanel" : undefined}
              aria-labelledby={tabs ? "portal-tab-about" : "portal-about-title"}
              className={`rounded-2xl border bg-card p-6 lg:sticky lg:top-8 ${
                tab === "about" ? "" : "hidden lg:block"
              }`}
            >
              <CompanyAbout company={company} branding={branding} headingId="portal-about-title" />
            </aside>
          </div>
        </>
      ) : (
        <div className="mt-8">{list}</div>
      )}
    </CareersShell>
  );
}

const WIDE = "(min-width: 1024px)";

/** Whether the lg layout (two columns, no tabs) is on. The server renders the phone layout. */
function useWideLayout(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

/** One posting: the whole card is a single link (title, facts, chips, dates). */
function PostingCard({
  job,
  orgSlug,
  source,
  now,
}: {
  job: CareerPosting;
  orgSlug: string;
  source?: CareersSource;
  now: number;
}) {
  const { t, lang } = useT();
  const days = daysSincePosted(job.published_at, now, job.org_timezone);
  const facts = factsLine(job, t);
  return (
    <Link
      className="group flex items-center gap-4 rounded-xl border bg-card p-5 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      to="/careers/$orgSlug/$jobSlug"
      params={{ orgSlug, jobSlug: job.job_slug }}
      // Only the origin travels to the posting; the filters stay on the portal's URL.
      search={source ? { source } : {}}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold wrap-anywhere">{job.title}</span>
          {isNewPosting(job.published_at, now, job.org_timezone) && (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
              {t("atsUi.careers.newBadge")}
            </span>
          )}
        </p>
        {facts && <p className="text-sm wrap-anywhere">{facts}</p>}
        <PostingChips job={job} />
        <p className="text-sm text-muted-foreground">
          {t("atsUi.careers.publishedAgo", { when: relativeDays(days, lang) })}
          {job.closes_at &&
            closesSoon(job.closes_at, now, job.org_timezone) &&
            ` · ${t("atsUi.careers.closesOn", { date: closingDay(job.closes_at, lang, job.org_timezone) })}`}
        </p>
      </div>
      <span className="hidden text-sm font-medium sm:inline">{t("atsUi.careers.viewPosting")}</span>
      <ChevronRight
        className="h-5 w-5 shrink-0 text-muted-foreground group-hover:text-foreground"
        aria-hidden="true"
      />
    </Link>
  );
}
