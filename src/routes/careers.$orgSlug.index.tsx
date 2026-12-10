import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { CareersNotFound, CareersShell } from "@/components/recruiting/careers/careers-layout";
import { getCareersPortal } from "@/lib/recruiting-careers.functions";
import { translate, useT } from "@/lib/i18n";
import { closingDay, formatPostingDate } from "@/lib/recruiting/posting-dates";

export const Route = createFileRoute("/careers/$orgSlug/")({
  loader: async ({ params }) => {
    const portal = await getCareersPortal({ data: { orgSlug: params.orgSlug } });
    // 404 only for an unknown or disabled company; an enabled portal without postings is a
    // normal page (200) with the empty state.
    if (!portal.enabled) throw notFound();
    return { jobs: portal.jobs, company: portal.company };
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData?.company
          ? `${translate("ats.careers.openings")} · ${loaderData.company}`
          : translate("ats.careers.portal"),
      },
    ],
  }),
  component: CareerPostings,
  notFoundComponent: () => <CareersNotFound />,
});

function CareersEmpty({ company }: { company?: string }) {
  const { t } = useT();
  return (
    <CareersShell company={company}>
      <div className="mx-auto max-w-md space-y-3 py-16 text-center">
        <h1 className="text-2xl font-semibold">{t("atsUi.careers.emptyTitle")}</h1>
        <p className="text-muted-foreground">{t("atsUi.careers.emptyBody")}</p>
      </div>
    </CareersShell>
  );
}

function CareerPostings() {
  const { jobs, company } = Route.useLoaderData();
  const { orgSlug } = Route.useParams();
  const { t, lang } = useT();
  if (!jobs.length) return <CareersEmpty company={company ?? undefined} />;
  const date = (iso: string, timeZone: string) => formatPostingDate(new Date(iso), lang, timeZone);
  return (
    <CareersShell company={company ?? jobs[0]?.org_name}>
      <h1 className="text-3xl font-semibold sm:text-4xl">{t("ats.careers.openings")}</h1>
      <ul className="mt-8 grid gap-3">
        {jobs.map((job) => (
          <li key={job.job_slug}>
            <Link
              className="group flex items-center gap-4 rounded-xl border bg-card p-5 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              to="/careers/$orgSlug/$jobSlug"
              params={{ orgSlug, jobSlug: job.job_slug }}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-semibold wrap-anywhere">{job.title}</p>
                <p className="text-sm text-muted-foreground">
                  {job.location && `${t("atsUi.careers.location", { location: job.location })} · `}
                  {t("atsUi.careers.publishedOn", {
                    date: date(job.published_at, job.org_timezone),
                  })}
                  {job.closes_at &&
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
        ))}
      </ul>
    </CareersShell>
  );
}
