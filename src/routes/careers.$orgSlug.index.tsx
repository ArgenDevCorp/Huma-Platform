import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { getCareerPostings } from "@/lib/recruiting-careers.functions";
import { translate, useT } from "@/lib/i18n";

export const Route = createFileRoute("/careers/$orgSlug/")({
  loader: async ({ params }) => {
    const jobs = await getCareerPostings({ data: { orgSlug: params.orgSlug } });
    if (!jobs.length) throw notFound();
    return jobs;
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: `${translate("ats.careers.openings")} · ${loaderData?.[0]?.org_name ?? translate("ats.careers.portal")}`,
      },
    ],
  }),
  component: CareerPostings,
});

function CareerPostings() {
  const jobs = Route.useLoaderData();
  const { orgSlug } = Route.useParams();
  const { t } = useT();
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8">
      <p className="mb-2 text-sm text-muted-foreground">{jobs[0]?.org_name}</p>
      <h1 className="text-3xl font-semibold sm:text-4xl">{t("ats.careers.openings")}</h1>
      <ul className="mt-8 divide-y border-y">
        {jobs.map((job) => (
          <li key={job.job_slug}>
            <Link
              className="block py-5 font-medium underline-offset-4 hover:underline"
              to="/careers/$orgSlug/$jobSlug"
              params={{ orgSlug, jobSlug: job.job_slug }}
            >
              {job.title}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
