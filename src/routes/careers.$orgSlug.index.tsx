import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import {
  CareersNotFound,
  CareersShell,
  PostingChips,
} from "@/components/recruiting/careers/careers-layout";
import { getCareersPortal } from "@/lib/recruiting-careers.functions";
import { translate, useT } from "@/lib/i18n";
import { factsLine } from "@/lib/recruiting/posting-facts";
import { closingDay } from "@/lib/recruiting/posting-dates";
import {
  CAREERS_FALLBACK_IMAGE,
  careersHead,
  careersSearch,
  careersUrl,
  closesSoon,
  daysSincePosted,
  isNewPosting,
  relativeDays,
} from "@/lib/recruiting/careers-seo";

export const Route = createFileRoute("/careers/$orgSlug/")({
  validateSearch: careersSearch,
  loader: async ({ params }) => {
    const page = await getCareersPortal({ data: { orgSlug: params.orgSlug } });
    // 404 only for an unknown or disabled company; an enabled portal without postings is a
    // normal page (200) with the empty state.
    if (!page?.company) throw notFound();
    return {
      jobs: page.jobs,
      company: page.company,
      logoUrl: page.logoUrl,
      now: page.now,
      url: careersUrl(page.origin, `/careers/${params.orgSlug}`),
      image: page.logoUrl ?? careersUrl(page.origin, CAREERS_FALLBACK_IMAGE),
    };
  },
  head: ({ loaderData }) =>
    loaderData
      ? careersHead({
          title: translate("atsUi.careers.workAt", { company: loaderData.company }),
          description: translate("atsUi.careers.portalDescription", {
            company: loaderData.company,
          }),
          url: loaderData.url,
          image: loaderData.image,
        })
      : { meta: [{ title: translate("ats.careers.portal") }] },
  component: CareerPostings,
  notFoundComponent: () => <CareersNotFound />,
});

function CareerPostings() {
  const { jobs, company, logoUrl, now } = Route.useLoaderData();
  const { orgSlug } = Route.useParams();
  const search = Route.useSearch();
  const { t, lang } = useT();
  if (!jobs.length)
    return (
      <CareersShell company={company} logoUrl={logoUrl}>
        <div className="mx-auto max-w-md space-y-3 py-16 text-center">
          <h1 className="text-2xl font-semibold">{t("atsUi.careers.emptyTitle")}</h1>
          <p className="text-muted-foreground">{t("atsUi.careers.emptyBody")}</p>
        </div>
      </CareersShell>
    );
  return (
    <CareersShell company={company} logoUrl={logoUrl}>
      <h1 className="text-3xl font-semibold wrap-anywhere sm:text-4xl">
        {t("atsUi.careers.workAt", { company })}
      </h1>
      <p className="mt-2 text-muted-foreground">
        {t("atsUi.careers.openCount", { count: jobs.length })}
      </p>
      <ul className="mt-8 grid gap-3">
        {jobs.map((job) => {
          const days = daysSincePosted(job.published_at, now, job.org_timezone);
          const facts = factsLine(job, t);
          return (
            <li key={job.job_slug}>
              <Link
                className="group flex items-center gap-4 rounded-xl border bg-card p-5 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                to="/careers/$orgSlug/$jobSlug"
                params={{ orgSlug, jobSlug: job.job_slug }}
                search={search}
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
                <span className="hidden text-sm font-medium sm:inline">
                  {t("atsUi.careers.viewPosting")}
                </span>
                <ChevronRight
                  className="h-5 w-5 shrink-0 text-muted-foreground group-hover:text-foreground"
                  aria-hidden="true"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </CareersShell>
  );
}
